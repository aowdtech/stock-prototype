import type { Prisma, MovementType } from '@prisma/client'
import Decimal from 'decimal.js'
import { BusinessRuleError } from './errors'

interface PostMovementInput {
  type: MovementType
  itemId: string
  branchId: string
  lotId?: string | null
  qtyDelta: Decimal
  unitCost: Decimal
  occurredAt?: Date
  source: {
    goodsReceiptId?: string
    stockIssueId?: string
    transferId?: string
    adjustmentId?: string
  }
  createdById: string
  notes?: string
}

const DECREMENT_TYPES: MovementType[] = ['ISSUE', 'TRANSFER_OUT', 'ADJUSTMENT_OUT', 'RECALL_HOLD']
const INCREMENT_TYPES: MovementType[] = ['RECEIPT', 'TRANSFER_IN', 'ADJUSTMENT_IN', 'COUNT_ADJUSTMENT']

type RawStockRow = {
  id: string
  qty_on_hand: string
  qty_reserved: string
  average_cost: string
  version: number
}

export async function postMovement(
  tx: Prisma.TransactionClient,
  input: PostMovementInput,
) {
  const { type, itemId, branchId, lotId, qtyDelta, unitCost, occurredAt, source, createdById, notes } = input
  const isDecrement = DECREMENT_TYPES.includes(type)
  const isIncrement = INCREMENT_TYPES.includes(type)

  let existingId: string | null = null
  let oldQty = new Decimal(0)
  let oldAvgCost = new Decimal(0)

  if (isDecrement) {
    const rows = await tx.$queryRaw<RawStockRow[]>`
      SELECT id, qty_on_hand, qty_reserved, average_cost, version
      FROM stock_on_hand
      WHERE item_id = ${itemId}
        AND branch_id = ${branchId}
        AND lot_id <=> ${lotId ?? null}
      FOR UPDATE
    `

    if (rows.length === 0 || new Decimal(rows[0].qty_on_hand).lte(0)) {
      throw new BusinessRuleError(
        `Insufficient stock: item ${itemId} at branch ${branchId} has no stock`,
      )
    }

    const row = rows[0]
    existingId = row.id
    oldQty = new Decimal(row.qty_on_hand)
    oldAvgCost = new Decimal(row.average_cost)

    const newQty = oldQty.plus(qtyDelta)
    if (newQty.lt(0)) {
      throw new BusinessRuleError(
        `Insufficient stock: need ${qtyDelta.abs().toFixed(4)}, have ${oldQty.toFixed(4)}`,
      )
    }
  } else {
    const row = await tx.stockOnHand.findFirst({
      where: { itemId, branchId, lotId: lotId ?? null },
      select: { id: true, qtyOnHand: true, averageCost: true },
    })
    if (row) {
      existingId = row.id
      oldQty = new Decimal(row.qtyOnHand.toString())
      oldAvgCost = new Decimal(row.averageCost.toString())
    }
  }

  const newQtyOnHand = oldQty.plus(qtyDelta)

  // Compute new average cost (only on increments)
  let newAvgCost = oldAvgCost
  if ((type === 'RECEIPT' || type === 'TRANSFER_IN' || type === 'ADJUSTMENT_IN') && qtyDelta.gt(0)) {
    if (newQtyOnHand.gt(0)) {
      newAvgCost = oldQty.times(oldAvgCost).plus(qtyDelta.times(unitCost)).div(newQtyOnHand)
    }
  }

  // Use current avg cost as unit cost for decrements if not provided
  const effectiveUnitCost = isDecrement && oldAvgCost.gt(0) ? oldAvgCost : unitCost

  // Upsert StockOnHand
  if (existingId) {
    await tx.stockOnHand.update({
      where: { id: existingId },
      data: {
        qtyOnHand: newQtyOnHand,
        averageCost: isIncrement ? newAvgCost : oldAvgCost,
        version: { increment: 1 },
      },
    })
  } else {
    await tx.stockOnHand.create({
      data: {
        itemId,
        branchId,
        lotId: lotId ?? null,
        qtyOnHand: newQtyOnHand,
        qtyReserved: new Decimal(0),
        averageCost: unitCost,
        version: 1,
      },
    })
  }

  // Insert movement
  const totalCost = qtyDelta.abs().times(effectiveUnitCost)
  const movement = await tx.stockMovement.create({
    data: {
      type,
      itemId,
      branchId,
      lotId: lotId ?? null,
      qtyDelta,
      unitCost: effectiveUnitCost,
      totalCost,
      occurredAt: occurredAt ?? new Date(),
      goodsReceiptId: source.goodsReceiptId ?? null,
      stockIssueId: source.stockIssueId ?? null,
      transferId: source.transferId ?? null,
      adjustmentId: source.adjustmentId ?? null,
      createdById,
      notes: notes ?? null,
    },
  })

  // Update Item.lastCost on receipts
  if (type === 'RECEIPT') {
    await tx.item.update({
      where: { id: itemId },
      data: { lastCost: unitCost },
    })
  }

  // Check if lot is now depleted
  if (lotId && newQtyOnHand.lte(0)) {
    const otherStock = await tx.stockOnHand.aggregate({
      where: { lotId, id: { not: existingId ?? '' } },
      _sum: { qtyOnHand: true },
    })
    const totalRemaining = new Decimal((otherStock._sum.qtyOnHand ?? 0).toString())
    if (totalRemaining.lte(0)) {
      await tx.lot.update({ where: { id: lotId }, data: { status: 'DEPLETED' } })
    }
  }

  return movement
}
