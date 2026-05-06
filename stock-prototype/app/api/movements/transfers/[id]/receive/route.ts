import { type NextRequest } from 'next/server'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { NotFoundError, BusinessRuleError, ValidationError } from '@/lib/errors'
import { postMovement } from '@/lib/post-movement'
import { receiveTransferSchema } from '@/lib/schemas/transfer'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession()
    const { id } = await params
    const body = await req.json()
    const parsed = receiveTransferSchema.safeParse(body)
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
        if (transfer.status !== 'IN_TRANSIT') {
          throw new BusinessRuleError('Transfer must be IN_TRANSIT to receive')
        }
        if (
          session.user.role === 'STOCK_OFFICER' &&
          transfer.destBranchId !== session.user.branchId
        ) {
          throw new NotFoundError('Transfer not found')
        }

        const lineMap = Object.fromEntries(transfer.lines.map((l) => [l.id, l]))
        let hasDiscrepancy = false

        for (const recv of input.lines) {
          const line = lineMap[recv.transferLineId]
          if (!line) {
            throw new BusinessRuleError(`Transfer line ${recv.transferLineId} not found`)
          }

          const qtyReceived = new Decimal(recv.qtyReceived)
          const qtySent = new Decimal(line.qtySent.toString())
          const unitCost = new Decimal(line.unitCost.toString())

          if (!qtyReceived.eq(qtySent)) {
            hasDiscrepancy = true
          }

          await tx.transferLine.update({
            where: { id: line.id },
            data: {
              qtyReceived,
              discrepancyNote: recv.discrepancyNote ?? null,
            },
          })

          if (qtyReceived.gt(0)) {
            await postMovement(tx, {
              type: 'TRANSFER_IN',
              itemId: line.itemId,
              branchId: transfer.destBranchId,
              lotId: line.lotId,
              qtyDelta: qtyReceived,
              unitCost,
              occurredAt: new Date(),
              source: { transferId: transfer.id },
              createdById: session.user.id,
            })
          }
        }

        return tx.transfer.update({
          where: { id },
          data: {
            status: hasDiscrepancy ? 'DISCREPANCY' : 'COMPLETED',
            receivedAt: new Date(),
            receivedById: session.user.id,
          },
        })
      },
      { isolationLevel: 'Serializable' },
    )

    return ok({
      id: result.id,
      docNumber: result.docNumber,
      status: result.status,
      receivedAt: result.receivedAt,
    })
  } catch (e) {
    return err(e)
  }
}
