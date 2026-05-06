import { type NextRequest } from 'next/server'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { NotFoundError, BusinessRuleError, ValidationError } from '@/lib/errors'
import { THRESHOLDS } from '@/lib/thresholds'
import { submitCountLinesSchema } from '@/lib/schemas/count'

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession()
    const { id } = await params
    const body = await req.json()
    const parsed = submitCountLinesSchema.safeParse(body)
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues.map((i) => i.message).join(', '))
    }

    const cs = await db.countSession.findUnique({
      where: { id },
      include: { lines: true },
    })

    if (!cs) throw new NotFoundError('Count session not found')
    if (session.user.role === 'STOCK_OFFICER' && cs.branchId !== session.user.branchId) {
      throw new NotFoundError('Count session not found')
    }
    if (cs.status !== 'IN_PROGRESS') {
      throw new BusinessRuleError('Count session must be IN_PROGRESS to update lines')
    }

    const lineMap = Object.fromEntries(cs.lines.map((l) => [l.id, l]))

    await db.$transaction(async (tx) => {
      for (const update of parsed.data.lines) {
        const line = lineMap[update.countLineId]
        if (!line) continue

        const countedQty = new Decimal(update.countedQty)
        const systemQty = new Decimal(line.systemQty.toString())
        const varianceQty = countedQty.minus(systemQty)

        const soh = await tx.stockOnHand.findFirst({
          where: {
            branchId: cs.branchId,
            itemId: line.itemId,
            lotId: line.lotId,
          },
          select: { averageCost: true },
        })
        const avgCost = soh ? new Decimal(soh.averageCost.toString()) : new Decimal(0)
        const varianceValue = varianceQty.abs().times(avgCost)

        const pctVariance = systemQty.gt(0)
          ? varianceQty.abs().div(systemQty)
          : new Decimal(0)

        const needsRecount =
          pctVariance.gt(THRESHOLDS.COUNT_VARIANCE_PCT) ||
          varianceValue.gt(THRESHOLDS.COUNT_VARIANCE_VALUE)

        await tx.countLine.update({
          where: { id: line.id },
          data: {
            countedQty,
            varianceQty,
            varianceValue,
            needsRecount,
            countedById: session.user.id,
            countedAt: new Date(),
            notes: update.notes ?? null,
          },
        })
      }
    })

    return ok({ updated: parsed.data.lines.length })
  } catch (e) {
    return err(e)
  }
}
