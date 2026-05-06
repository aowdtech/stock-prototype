import { type NextRequest } from 'next/server'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { AuthorizationError, NotFoundError, BusinessRuleError } from '@/lib/errors'
import { postMovement } from '@/lib/post-movement'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession()
    if (session.user.role !== 'BRANCH_MANAGER') {
      throw new AuthorizationError('Only managers can approve adjustments')
    }

    const { id } = await params
    const body = await req.json().catch(() => ({}))
    const decisionNote: string | undefined = body.decisionNote

    const result = await db.$transaction(
      async (tx) => {
        const adj = await tx.adjustment.findUnique({
          where: { id },
          include: { lines: true, approval: true },
        })

        if (!adj) throw new NotFoundError('Adjustment not found')
        if (adj.status !== 'PENDING_APPROVAL') {
          throw new BusinessRuleError('Adjustment is not pending approval')
        }
        if (!adj.approval) throw new BusinessRuleError('No approval record')
        if (adj.approval.requestedById === session.user.id) {
          throw new AuthorizationError('Cannot approve own adjustment')
        }

        for (const line of adj.lines) {
          const qtyDelta = new Decimal(line.qtyDelta.toString())
          const unitCost = new Decimal(line.unitCost.toString())
          const movementType = qtyDelta.gt(0) ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT'

          await postMovement(tx, {
            type: movementType,
            itemId: line.itemId,
            branchId: adj.branchId,
            lotId: line.lotId,
            qtyDelta,
            unitCost,
            occurredAt: adj.occurredAt,
            source: { adjustmentId: adj.id },
            createdById: session.user.id,
          })
        }

        await tx.adjustment.update({
          where: { id },
          data: { status: 'POSTED' },
        })

        await tx.approval.update({
          where: { id: adj.approval.id },
          data: {
            status: 'APPROVED',
            approvedById: session.user.id,
            decidedAt: new Date(),
            decisionNote: decisionNote ?? null,
          },
        })

        return tx.adjustment.findUniqueOrThrow({
          where: { id },
          include: { approval: true },
        })
      },
      { isolationLevel: 'Serializable' },
    )

    return ok({
      id: result.id,
      docNumber: result.docNumber,
      status: result.status,
      approvalStatus: result.approval?.status ?? null,
    })
  } catch (e) {
    return err(e)
  }
}
