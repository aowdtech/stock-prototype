import { type NextRequest } from 'next/server'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { NotFoundError, BusinessRuleError } from '@/lib/errors'
import { postMovement } from '@/lib/post-movement'

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession()
    const { id } = await params

    const result = await db.$transaction(
      async (tx) => {
        const transfer = await tx.transfer.findUnique({
          where: { id },
          include: { lines: true },
        })

        if (!transfer) throw new NotFoundError('Transfer not found')
        if (transfer.status !== 'DRAFT') {
          throw new BusinessRuleError('Transfer must be in DRAFT status to ship')
        }
        if (
          session.user.role === 'STOCK_OFFICER' &&
          transfer.sourceBranchId !== session.user.branchId
        ) {
          throw new NotFoundError('Transfer not found')
        }

        for (const line of transfer.lines) {
          const qtySent = new Decimal(line.qtySent.toString())

          const sohRows = await tx.$queryRaw<Array<{ qty_on_hand: string; qty_reserved: string; average_cost: string }>>`
            SELECT qty_on_hand, qty_reserved, average_cost FROM stock_on_hand
            WHERE item_id = ${line.itemId}
              AND branch_id = ${transfer.sourceBranchId}
              AND lot_id <=> ${line.lotId ?? null}
            FOR UPDATE
          `

          if (sohRows.length === 0) {
            throw new BusinessRuleError(
              `No stock for item ${line.itemId} at source branch`,
            )
          }

          const available = new Decimal(sohRows[0].qty_on_hand).minus(
            new Decimal(sohRows[0].qty_reserved),
          )
          if (available.lt(qtySent)) {
            throw new BusinessRuleError(
              `Insufficient stock for item ${line.itemId}: need ${qtySent.toFixed(4)}, have ${available.toFixed(4)}`,
            )
          }

          const unitCost = new Decimal(sohRows[0].average_cost)

          await tx.transferLine.update({
            where: { id: line.id },
            data: { unitCost },
          })

          await postMovement(tx, {
            type: 'TRANSFER_OUT',
            itemId: line.itemId,
            branchId: transfer.sourceBranchId,
            lotId: line.lotId,
            qtyDelta: qtySent.negated(),
            unitCost,
            occurredAt: new Date(),
            source: { transferId: transfer.id },
            createdById: session.user.id,
          })
        }

        return tx.transfer.update({
          where: { id },
          data: {
            status: 'IN_TRANSIT',
            shippedAt: new Date(),
            shippedById: session.user.id,
          },
        })
      },
      { isolationLevel: 'Serializable' },
    )

    return ok({
      id: result.id,
      docNumber: result.docNumber,
      status: result.status,
      shippedAt: result.shippedAt,
    })
  } catch (e) {
    return err(e)
  }
}
