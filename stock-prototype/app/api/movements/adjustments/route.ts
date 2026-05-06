import { type NextRequest } from 'next/server'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { ValidationError } from '@/lib/errors'
import { branchScope } from '@/lib/scope'
import { nextDocNumber } from '@/lib/doc-number'
import { createAdjustmentSchema } from '@/lib/schemas/adjustment'

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    const sp = req.nextUrl.searchParams
    const branchId = branchScope(session, sp.get('branchId') ?? undefined)
    const status = sp.get('status') ?? undefined
    const reason = sp.get('reason') ?? undefined
    const page = Math.max(1, parseInt(sp.get('page') ?? '1'))
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get('pageSize') ?? '25')))

    const where = {
      ...(branchId ? { branchId } : {}),
      ...(status ? { status: status as never } : {}),
      ...(reason ? { reason: reason as never } : {}),
    }

    const canViewCost = session.user.role === 'BRANCH_MANAGER'

    const [adjustments, total] = await Promise.all([
      db.adjustment.findMany({
        where,
        include: {
          branch: { select: { id: true, name: true } },
          lines: { select: { qtyDelta: true, lineTotal: true } },
          approval: { select: { status: true } },
        },
        orderBy: { occurredAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.adjustment.count({ where }),
    ])

    return ok({
      adjustments: adjustments.map((a) => ({
        id: a.id,
        docNumber: a.docNumber,
        status: a.status,
        branchId: a.branchId,
        branchName: a.branch.name,
        reason: a.reason,
        occurredAt: a.occurredAt,
        lineCount: a.lines.length,
        totalValue: canViewCost
          ? a.lines
              .reduce((sum, l) => sum.plus(new Decimal(l.lineTotal.toString())), new Decimal(0))
              .toString()
          : undefined,
        approvalStatus: a.approval?.status ?? null,
        createdAt: a.createdAt,
      })),
      total,
      page,
      pageSize,
    })
  } catch (e) {
    return err(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession()
    const body = await req.json()
    const parsed = createAdjustmentSchema.safeParse(body)
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues.map((i) => i.message).join(', '))
    }

    const input = parsed.data
    branchScope(session, input.branchId)

    const adjustment = await db.$transaction(async (tx) => {
      const docNumber = await nextDocNumber(tx, 'ADJ')

      const adj = await tx.adjustment.create({
        data: {
          docNumber,
          status: 'PENDING_APPROVAL',
          branchId: input.branchId,
          reason: input.reason,
          countSessionId: input.countSessionId ?? null,
          occurredAt: input.occurredAt ? new Date(input.occurredAt) : new Date(),
          notes: input.notes,
          createdById: session.user.id,
        },
      })

      for (const line of input.lines) {
        const qtyDelta = new Decimal(line.qtyDelta)

        const soh = await tx.stockOnHand.findFirst({
          where: {
            branchId: input.branchId,
            itemId: line.itemId,
            ...(line.lotId ? { lotId: line.lotId } : {}),
          },
          select: { averageCost: true },
        })
        const unitCost = soh ? new Decimal(soh.averageCost.toString()) : new Decimal(0)
        const lineTotal = qtyDelta.abs().times(unitCost)

        await tx.adjustmentLine.create({
          data: {
            adjustmentId: adj.id,
            itemId: line.itemId,
            lotId: line.lotId ?? null,
            qtyDelta,
            unitCost,
            lineTotal,
          },
        })
      }

      await tx.approval.create({
        data: {
          subjectType: 'ADJUSTMENT',
          adjustmentId: adj.id,
          status: 'PENDING',
          requestedById: session.user.id,
          requestReason: `Adjustment ${docNumber} — ${input.reason}`,
        },
      })

      return tx.adjustment.findUniqueOrThrow({
        where: { id: adj.id },
        include: { branch: true, lines: true, approval: true },
      })
    })

    return ok(
      {
        id: adjustment.id,
        docNumber: adjustment.docNumber,
        status: adjustment.status,
        branchId: adjustment.branchId,
        branchName: adjustment.branch.name,
        reason: adjustment.reason,
        lineCount: adjustment.lines.length,
        approvalStatus: adjustment.approval?.status ?? null,
        createdAt: adjustment.createdAt,
      },
      201,
    )
  } catch (e) {
    return err(e)
  }
}
