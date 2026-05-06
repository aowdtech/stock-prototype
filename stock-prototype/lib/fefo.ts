import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import type { Prisma } from '@prisma/client'

export interface LotAllocation {
  lotId: string
  lotNumber: string
  qty: Decimal
  expiryDate: Date
  qtyAvailable: Decimal
}

export interface FefoResult {
  suggestion: LotAllocation[]
  shortfall: Decimal
}

export async function suggestLotsForIssue(
  tx: Prisma.TransactionClient | typeof db,
  input: { itemId: string; branchId: string; qtyNeeded: Decimal },
): Promise<FefoResult> {
  const { itemId, branchId, qtyNeeded } = input

  const positions = await tx.stockOnHand.findMany({
    where: {
      itemId,
      branchId,
      lot: { status: 'AVAILABLE' },
    },
    include: { lot: true },
    orderBy: [
      { lot: { expiryDate: 'asc' } },
      { lot: { manufactureDate: 'asc' } },
      { lot: { receivedAt: 'asc' } },
    ],
  })

  const allocation: LotAllocation[] = []
  let remaining = new Decimal(qtyNeeded.toString())

  for (const pos of positions) {
    if (remaining.lte(0)) break
    if (!pos.lot) continue
    const available = new Decimal(pos.qtyOnHand.toString()).minus(new Decimal(pos.qtyReserved.toString()))
    if (available.lte(0)) continue

    const take = Decimal.min(available, remaining)
    allocation.push({
      lotId: pos.lot.id,
      lotNumber: pos.lot.lotNumber,
      qty: take,
      expiryDate: pos.lot.expiryDate,
      qtyAvailable: available,
    })
    remaining = remaining.minus(take)
  }

  return {
    suggestion: allocation,
    shortfall: remaining.gt(0) ? remaining : new Decimal(0),
  }
}
