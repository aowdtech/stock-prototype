import { type NextRequest } from 'next/server'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { AuthorizationError, NotFoundError, BusinessRuleError } from '@/lib/errors'
import { postMovement } from '@/lib/post-movement'
import { nextDocNumber } from '@/lib/doc-number'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession()
    if (session.user.role !== 'BRANCH_MANAGER') {
      throw new AuthorizationError('Only managers can approve count sessions')
    }

    const { id } = await params
    const body = await req.json().catch(() => ({}))
    const decisionNote: string | undefined = body.decisionNote

    const result = await db.$transaction(
      async (tx) => {
        const cs = await tx.countSession.findUnique({
          where: { id },
          include: { lines: true, approval: true },
        })

        if (!cs) throw new NotFoundError('Count session not found')
        if (cs.status !== 'PENDING_APPROVAL') {
          throw new BusinessRuleError('Count session is not pending approval')
        }
        if (!cs.approval) throw new BusinessRuleError('No approval record')
        if (cs.approval.requestedById === session.user.id) {
          throw new AuthorizationError('Cannot approve own submission')
        }

        const docNumber = await nextDocNumber(tx, 'ADJ')

        const adj = await tx.adjustment.create({
          data: {
            docNumber,
            status: 'POSTED',
            branchId: cs.branchId,
            reason: 'COUNT_VARIANCE',
            countSessionId: id,
            notes: `Count session ${cs.docNumber} approved`,
            createdById: session.user.id,
          },
        })

        for (const line of cs.lines) {
          if (!line.varianceQty) continue
          const varianceQty = new Decimal(line.varianceQty.toString())
          if (varianceQty.isZero()) continue

          const soh = await tx.stockOnHand.findFirst({
            where: {
              branchId: cs.branchId,
              itemId: line.itemId,
              lotId: line.lotId,
            },
            select: { averageCost: true },
          })
          const unitCost = soh ? new Decimal(soh.averageCost.toString()) : new Decimal(0)
          const lineTotal = varianceQty.abs().times(unitCost)

          await tx.adjustmentLine.create({
            data: {
              adjustmentId: adj.id,
              itemId: line.itemId,
              lotId: line.lotId,
              qtyDelta: varianceQty,
              unitCost,
              lineTotal,
            },
          })

          const movementType = varianceQty.gt(0) ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT'
          await postMovement(tx, {
            type: movementType,
            itemId: line.itemId,
            branchId: cs.branchId,
            lotId: line.lotId,
            qtyDelta: varianceQty,
            unitCost,
            occurredAt: new Date(),
            source: { adjustmentId: adj.id },
            createdById: session.user.id,
          })
        }

        await tx.approval.update({
          where: { id: cs.approval.id },
          data: {
            status: 'APPROVED',
            approvedById: session.user.id,
            decidedAt: new Date(),
            decisionNote: decisionNote ?? null,
          },
        })

        return tx.countSession.update({
          where: { id },
          data: { status: 'COMPLETED', completedAt: new Date() },
        })
      },
      { isolationLevel: 'Serializable' },
    )

    return ok({
      id: result.id,
      docNumber: result.docNumber,
      status: result.status,
      completedAt: result.completedAt,
    })
  } catch (e) {
    return err(e)
  }
}
