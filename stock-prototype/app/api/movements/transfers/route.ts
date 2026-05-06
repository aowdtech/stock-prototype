import { type NextRequest } from 'next/server'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { ValidationError, BusinessRuleError } from '@/lib/errors'
import { branchScope } from '@/lib/scope'
import { nextDocNumber } from '@/lib/doc-number'
import { createTransferSchema } from '@/lib/schemas/transfer'

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    const sp = req.nextUrl.searchParams
    const branchId = branchScope(session, sp.get('branchId') ?? undefined)
    const status = sp.get('status') ?? undefined
    const direction = sp.get('direction') ?? 'both'
    const q = sp.get('q') ?? undefined
    const page = Math.max(1, parseInt(sp.get('page') ?? '1'))
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get('pageSize') ?? '25')))

    const where = {
      ...(branchId
        ? direction === 'out'
          ? { sourceBranchId: branchId }
          : direction === 'in'
          ? { destBranchId: branchId }
          : { OR: [{ sourceBranchId: branchId }, { destBranchId: branchId }] }
        : {}),
      ...(status ? { status: status as never } : {}),
      ...(q ? { docNumber: { contains: q } } : {}),
    }

    const [transfers, total] = await Promise.all([
      db.transfer.findMany({
        where,
        include: {
          sourceBranch: { select: { id: true, name: true } },
          destBranch: { select: { id: true, name: true } },
          lines: { select: { qtySent: true, qtyReceived: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.transfer.count({ where }),
    ])

    return ok({
      transfers: transfers.map((t) => ({
        id: t.id,
        docNumber: t.docNumber,
        status: t.status,
        sourceBranchId: t.sourceBranchId,
        sourceBranchName: t.sourceBranch.name,
        destBranchId: t.destBranchId,
        destBranchName: t.destBranch.name,
        lineCount: t.lines.length,
        totalQtySent: t.lines
          .reduce((s, l) => s.plus(new Decimal(l.qtySent.toString())), new Decimal(0))
          .toString(),
        shippedAt: t.shippedAt,
        receivedAt: t.receivedAt,
        createdAt: t.createdAt,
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
    const parsed = createTransferSchema.safeParse(body)
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues.map((i) => i.message).join(', '))
    }

    const input = parsed.data
    branchScope(session, input.sourceBranchId)

    if (input.sourceBranchId === input.destBranchId) {
      throw new BusinessRuleError('Source and destination branches must be different')
    }

    const transfer = await db.$transaction(async (tx) => {
      const docNumber = await nextDocNumber(tx, 'TR')

      const tr = await tx.transfer.create({
        data: {
          docNumber,
          status: 'DRAFT',
          sourceBranchId: input.sourceBranchId,
          destBranchId: input.destBranchId,
          notes: input.notes ?? null,
          createdById: session.user.id,
        },
      })

      for (const line of input.lines) {
        const qtySent = new Decimal(line.qtySent)

        let unitCost = new Decimal(0)
        const soh = await tx.stockOnHand.findFirst({
          where: {
            itemId: line.itemId,
            branchId: input.sourceBranchId,
            ...(line.lotId ? { lotId: line.lotId } : {}),
          },
        })
        if (soh) {
          unitCost = new Decimal(soh.averageCost.toString())
        }

        await tx.transferLine.create({
          data: {
            transferId: tr.id,
            itemId: line.itemId,
            lotId: line.lotId ?? null,
            qtySent,
            unitCost,
          },
        })
      }

      return tx.transfer.findUniqueOrThrow({
        where: { id: tr.id },
        include: {
          sourceBranch: true,
          destBranch: true,
          lines: true,
        },
      })
    })

    return ok(
      {
        id: transfer.id,
        docNumber: transfer.docNumber,
        status: transfer.status,
        sourceBranchId: transfer.sourceBranchId,
        sourceBranchName: transfer.sourceBranch.name,
        destBranchId: transfer.destBranchId,
        destBranchName: transfer.destBranch.name,
        lineCount: transfer.lines.length,
        createdAt: transfer.createdAt,
      },
      201,
    )
  } catch (e) {
    return err(e)
  }
}
