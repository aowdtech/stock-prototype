import { type NextRequest } from 'next/server'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { AuthorizationError, NotFoundError, BusinessRuleError, ValidationError } from '@/lib/errors'
import { postMovement } from '@/lib/post-movement'
import { nextDocNumber } from '@/lib/doc-number'
import { resolveDiscrepancySchema } from '@/lib/schemas/transfer'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession()
    if (session.user.role !== 'BRANCH_MANAGER') {
      throw new AuthorizationError('Only managers can resolve discrepancies')
    }

    const { id } = await params
    const body = await req.json()
    const parsed = resolveDiscrepancySchema.safeParse(body)
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues.map((i) => i.message).join(', '))
    }

    const input = parsed.data

    const result = await db.$transaction(
      async (tx) => {
        const transfer = await tx.transfer.findUnique({
          where: { id },
          include: { lines: true },
        })

        if (!transfer) throw new NotFoundError('Transfer not found')
        if (transfer.status !== 'DISCREPANCY') {
          throw new BusinessRuleError('Transfer must be in DISCREPANCY status to resolve')
        }

        if (input.resolution === 'LOST_IN_TRANSIT') {
          const discrepancyLines = transfer.lines.filter((l) => {
            if (!l.qtyReceived) return false
            return !new Decimal(l.qtyReceived.toString()).eq(new Decimal(l.qtySent.toString()))
          })

          for (const line of discrepancyLines) {
            const qtySent = new Decimal(line.qtySent.toString())
            const qtyReceived = new Decimal(line.qtyReceived!.toString())
            const lostQty = qtySent.minus(qtyReceived)

            if (lostQty.gt(0)) {
              const docNumber = await nextDocNumber(tx, 'ADJ')
              const unitCost = new Decimal(line.unitCost.toString())

              const adj = await tx.adjustment.create({
                data: {
                  docNumber,
                  status: 'POSTED',
                  branchId: transfer.sourceBranchId,
                  reason: 'THEFT_LOSS',
                  notes: `Transfer ${transfer.docNumber} lost in transit: ${input.decisionNote}`,
                  createdById: session.user.id,
                },
              })

              await tx.adjustmentLine.create({
                data: {
                  adjustmentId: adj.id,
                  itemId: line.itemId,
                  lotId: line.lotId,
                  qtyDelta: lostQty.negated(),
                  unitCost,
                  lineTotal: lostQty.times(unitCost),
                },
              })
            }
          }
        } else if (
          (input.resolution === 'RECOUNT' || input.resolution === 'EDIT_RECEIVED') &&
          input.lines
        ) {
          const lineMap = Object.fromEntries(transfer.lines.map((l) => [l.id, l]))

          for (const updated of input.lines) {
            const line = lineMap[updated.transferLineId]
            if (!line) continue

            const oldReceived = line.qtyReceived
              ? new Decimal(line.qtyReceived.toString())
              : new Decimal(0)
            const newReceived = new Decimal(updated.qtyReceived)
            const delta = newReceived.minus(oldReceived)
            const unitCost = new Decimal(line.unitCost.toString())

            if (!delta.isZero() && delta.gt(0)) {
              await postMovement(tx, {
                type: 'TRANSFER_IN',
                itemId: line.itemId,
                branchId: transfer.destBranchId,
                lotId: line.lotId,
                qtyDelta: delta,
                unitCost,
                occurredAt: new Date(),
                source: { transferId: transfer.id },
                createdById: session.user.id,
              })
            }

            await tx.transferLine.update({
              where: { id: line.id },
              data: { qtyReceived: newReceived },
            })
          }
        }

        return tx.transfer.update({
          where: { id },
          data: { status: 'COMPLETED' },
        })
      },
      { isolationLevel: 'Serializable' },
    )

    return ok({
      id: result.id,
      docNumber: result.docNumber,
      status: result.status,
    })
  } catch (e) {
    return err(e)
  }
}
