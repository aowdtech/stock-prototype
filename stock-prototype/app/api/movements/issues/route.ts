import { type NextRequest } from 'next/server'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { ValidationError, BusinessRuleError } from '@/lib/errors'
import { branchScope } from '@/lib/scope'
import { nextDocNumber } from '@/lib/doc-number'
import { postMovement } from '@/lib/post-movement'
import { suggestLotsForIssue } from '@/lib/fefo'
import { createIssueSchema } from '@/lib/schemas/issue'
import { THRESHOLDS } from '@/lib/thresholds'

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    const sp = req.nextUrl.searchParams
    const branchId = branchScope(session, sp.get('branchId') ?? undefined)
    const reason = sp.get('reason') ?? undefined
    const status = sp.get('status') ?? undefined
    const q = sp.get('q') ?? undefined
    const from = sp.get('from') ? new Date(sp.get('from')!) : undefined
    const to = sp.get('to') ? new Date(sp.get('to')!) : undefined
    const page = Math.max(1, parseInt(sp.get('page') ?? '1'))
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get('pageSize') ?? '25')))

    const where = {
      ...(branchId ? { branchId } : {}),
      ...(reason ? { reason: reason as never } : {}),
      ...(status ? { status: status as never } : {}),
      ...(from || to
        ? {
            occurredAt: {
              ...(from ? { gte: from } : {}),
              ...(to ? { lte: to } : {}),
            },
          }
        : {}),
      ...(q
        ? {
            OR: [
              { docNumber: { contains: q } },
              { reference: { contains: q } },
            ],
          }
        : {}),
    }

    const canViewCost = session.user.role === 'BRANCH_MANAGER'

    const [issues, total] = await Promise.all([
      db.stockIssue.findMany({
        where,
        include: {
          branch: { select: { id: true, name: true } },
          lines: { select: { qty: true, lineTotal: true } },
          approval: { select: { status: true } },
        },
        orderBy: { occurredAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.stockIssue.count({ where }),
    ])

    return ok({
      issues: issues.map((i) => ({
        id: i.id,
        docNumber: i.docNumber,
        status: i.status,
        branchId: i.branchId,
        branchName: i.branch.name,
        reason: i.reason,
        reference: i.reference,
        occurredAt: i.occurredAt,
        lineCount: i.lines.length,
        totalQty: i.lines
          .reduce((sum, l) => sum.plus(new Decimal(l.qty.toString())), new Decimal(0))
          .toString(),
        totalValue: canViewCost ? i.totalValue.toString() : undefined,
        approvalStatus: i.approval?.status ?? null,
        createdAt: i.createdAt,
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
    const parsed = createIssueSchema.safeParse(body)
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues.map((i) => i.message).join(', '))
    }

    const input = parsed.data
    branchScope(session, input.branchId)

    for (const line of input.lines) {
      if (line.fefoOverridden && !line.overrideReason) {
        throw new BusinessRuleError('Override reason required when FEFO is overridden')
      }
    }

    const issue = await db.$transaction(
      async (tx) => {
        const docNumber = await nextDocNumber(tx, 'SI')

        const resolvedLines: Array<{
          itemId: string
          lotId: string | null
          qty: Decimal
          unitCost: Decimal
          lineTotal: Decimal
          fefoOverridden: boolean
          overrideReason: string | null
        }> = []

        for (const line of input.lines) {
          const qty = new Decimal(line.qty)

          if (line.lotId) {
            const soh = await tx.stockOnHand.findFirst({
              where: {
                itemId: line.itemId,
                branchId: input.branchId,
                lotId: line.lotId,
              },
              include: { lot: true },
            })

            const available = soh
              ? new Decimal(soh.qtyOnHand.toString()).minus(new Decimal(soh.qtyReserved.toString()))
              : new Decimal(0)

            if (available.lt(qty)) {
              throw new BusinessRuleError(
                `Insufficient stock for item ${line.itemId}: need ${qty.toFixed(4)}, have ${available.toFixed(4)}`,
              )
            }

            const avgCost = soh
              ? new Decimal(soh.averageCost.toString())
              : new Decimal(0)

            resolvedLines.push({
              itemId: line.itemId,
              lotId: line.lotId,
              qty,
              unitCost: avgCost,
              lineTotal: qty.times(avgCost),
              fefoOverridden: line.fefoOverridden ?? false,
              overrideReason: line.overrideReason ?? null,
            })
          } else {
            const fefoResult = await suggestLotsForIssue(tx, {
              itemId: line.itemId,
              branchId: input.branchId,
              qtyNeeded: qty,
            })

            if (fefoResult.shortfall.gt(0)) {
              throw new BusinessRuleError(
                `Insufficient stock for item ${line.itemId}: shortfall of ${fefoResult.shortfall.toFixed(4)}`,
              )
            }

            for (const alloc of fefoResult.suggestion) {
              const soh = await tx.stockOnHand.findFirst({
                where: {
                  itemId: line.itemId,
                  branchId: input.branchId,
                  lotId: alloc.lotId,
                },
              })
              const avgCost = soh ? new Decimal(soh.averageCost.toString()) : new Decimal(0)

              resolvedLines.push({
                itemId: line.itemId,
                lotId: alloc.lotId,
                qty: alloc.qty,
                unitCost: avgCost,
                lineTotal: alloc.qty.times(avgCost),
                fefoOverridden: false,
                overrideReason: null,
              })
            }
          }
        }

        const totalValue = resolvedLines.reduce(
          (sum, l) => sum.plus(l.lineTotal),
          new Decimal(0),
        )

        const needsApproval =
          session.user.role === 'STOCK_OFFICER' &&
          totalValue.gt(THRESHOLDS.ISSUE_REQUIRES_APPROVAL_VALUE)

        const status = needsApproval ? 'PENDING_APPROVAL' : 'POSTED'

        const si = await tx.stockIssue.create({
          data: {
            docNumber,
            status,
            branchId: input.branchId,
            reason: input.reason,
            reference: input.reference ?? null,
            occurredAt: input.occurredAt ? new Date(input.occurredAt) : new Date(),
            notes: input.notes ?? null,
            totalValue,
            createdById: session.user.id,
          },
        })

        for (const line of resolvedLines) {
          await tx.stockIssueLine.create({
            data: {
              issueId: si.id,
              itemId: line.itemId,
              lotId: line.lotId,
              qty: line.qty,
              unitCost: line.unitCost,
              lineTotal: line.lineTotal,
              fefoOverridden: line.fefoOverridden,
              overrideReason: line.overrideReason,
            },
          })
        }

        if (needsApproval) {
          await tx.approval.create({
            data: {
              subjectType: 'STOCK_ISSUE',
              stockIssueId: si.id,
              status: 'PENDING',
              requestedById: session.user.id,
              requestReason: `Issue total ฿${totalValue.toFixed(2)} exceeds approval threshold`,
            },
          })
        } else {
          for (const line of resolvedLines) {
            await postMovement(tx, {
              type: 'ISSUE',
              itemId: line.itemId,
              branchId: input.branchId,
              lotId: line.lotId,
              qtyDelta: line.qty.negated(),
              unitCost: line.unitCost,
              occurredAt: input.occurredAt ? new Date(input.occurredAt) : new Date(),
              source: { stockIssueId: si.id },
              createdById: session.user.id,
              notes: input.notes,
            })
          }
        }

        return tx.stockIssue.findUniqueOrThrow({
          where: { id: si.id },
          include: {
            branch: true,
            lines: true,
            approval: true,
          },
        })
      },
      { isolationLevel: 'Serializable' },
    )

    return ok(
      {
        id: issue.id,
        docNumber: issue.docNumber,
        status: issue.status,
        branchId: issue.branchId,
        branchName: issue.branch.name,
        reason: issue.reason,
        reference: issue.reference,
        occurredAt: issue.occurredAt,
        notes: issue.notes,
        totalValue: issue.totalValue.toString(),
        lineCount: issue.lines.length,
        approvalStatus: issue.approval?.status ?? null,
        createdAt: issue.createdAt,
      },
      201,
    )
  } catch (e) {
    return err(e)
  }
}
