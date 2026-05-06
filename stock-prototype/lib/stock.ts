import Decimal from 'decimal.js'

export type StockStatus = 'OK' | 'LOW' | 'OUT' | 'EXPIRING' | 'EXPIRED'

export type LotSeverity = 'expired' | 'critical' | 'warning' | 'healthy'

export function computeStockStatus(
  qtyAvailable: Decimal,
  reorderPoint: Decimal | null,
  lots: Array<{ expiryDate: Date; qtyOnHand: Decimal }>,
): StockStatus {
  if (qtyAvailable.lte(0)) return 'OUT'

  const now = new Date()
  const in7Days = new Date(now.getTime() + 7 * 86400000)

  let hasExpired = false
  let hasExpiring = false

  for (const lot of lots) {
    if (lot.qtyOnHand.lte(0)) continue
    if (lot.expiryDate <= now) hasExpired = true
    else if (lot.expiryDate <= in7Days) hasExpiring = true
  }

  if (hasExpired) return 'EXPIRED'
  if (hasExpiring) return 'EXPIRING'
  if (reorderPoint && qtyAvailable.lt(reorderPoint)) return 'LOW'
  return 'OK'
}

export function lotSeverity(daysToExpiry: number): LotSeverity {
  if (daysToExpiry < 0) return 'expired'
  if (daysToExpiry <= 7) return 'critical'
  if (daysToExpiry <= 30) return 'warning'
  return 'healthy'
}

export function daysToExpiry(expiryDate: Date): number {
  return Math.ceil((expiryDate.getTime() - Date.now()) / 86400000)
}

export const STATUS_ORDER: Record<StockStatus, number> = {
  EXPIRED: 0,
  EXPIRING: 1,
  OUT: 2,
  LOW: 3,
  OK: 4,
}
