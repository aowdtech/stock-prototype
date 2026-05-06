import { type NextRequest } from 'next/server'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { branchScope } from '@/lib/scope'
import { computeStockStatus, daysToExpiry, STATUS_ORDER } from '@/lib/stock'

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    const sp = req.nextUrl.searchParams

    const branchId = branchScope(session, sp.get('branchId') ?? undefined)
    const categoryId = sp.get('categoryId') ?? undefined
    const status = sp.get('status') ?? undefined
    const q = sp.get('q') ?? undefined
    const lotTrackedOnly = sp.get('lotTrackedOnly') === 'true'
    const page = Math.max(1, parseInt(sp.get('page') ?? '1'))
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get('pageSize') ?? '25')))

    const rows = await db.stockOnHand.findMany({
      where: {
        ...(branchId ? { branchId } : {}),
        item: {
          isActive: true,
          deletedAt: null,
          ...(categoryId ? { categoryId } : {}),
          ...(lotTrackedOnly ? { trackingMode: { not: 'NONE' } } : {}),
          ...(q
            ? {
                OR: [
                  { name: { contains: q } },
                  { sku: { contains: q } },
                  { brand: { contains: q } },
                ],
              }
            : {}),
        },
      },
      include: {
        item: { include: { category: true } },
        lot: true,
        branch: true,
      },
    })

    const rules = await db.reorderRule.findMany({
      where: {
        isActive: true,
        ...(branchId ? { branchId } : {}),
      },
    })
    const ruleMap = new Map(rules.map((r) => [`${r.itemId}:${r.branchId}`, r]))

    const groups = new Map<string, typeof rows>()
    for (const row of rows) {
      const key = `${row.itemId}:${row.branchId}`
      const g = groups.get(key)
      if (g) g.push(row)
      else groups.set(key, [row])
    }

    const canViewCost = session.user.role === 'BRANCH_MANAGER'

    let items = Array.from(groups.entries()).map(([key, g]) => {
      const first = g[0]
      let totalOnHand = new Decimal(0)
      let totalReserved = new Decimal(0)
      let weightedCostSum = new Decimal(0)
      let nextExpiry: Date | null = null
      const lotsForStatus: Array<{ expiryDate: Date; qtyOnHand: Decimal }> = []
      let lotCount = 0

      for (const row of g) {
        const qty = new Decimal(row.qtyOnHand.toString())
        const res = new Decimal(row.qtyReserved.toString())
        const avgCost = new Decimal(row.averageCost.toString())
        totalOnHand = totalOnHand.plus(qty)
        totalReserved = totalReserved.plus(res)
        weightedCostSum = weightedCostSum.plus(qty.times(avgCost))
        if (row.lot) {
          lotCount++
          lotsForStatus.push({ expiryDate: row.lot.expiryDate, qtyOnHand: qty })
          if (qty.gt(0) && (!nextExpiry || row.lot.expiryDate < nextExpiry)) {
            nextExpiry = row.lot.expiryDate
          }
        }
      }

      const qtyAvailable = totalOnHand.minus(totalReserved)
      const avgCost = totalOnHand.gt(0) ? weightedCostSum.div(totalOnHand) : new Decimal(0)
      const rule = ruleMap.get(key)
      const computedStatus = computeStockStatus(
        qtyAvailable,
        rule ? new Decimal(rule.reorderPoint.toString()) : null,
        lotsForStatus,
      )
      const days = nextExpiry ? daysToExpiry(nextExpiry) : null

      return {
        itemId: first.item.id,
        sku: first.item.sku,
        name: first.item.name,
        brand: first.item.brand,
        categoryName: first.item.category.name,
        trackingMode: first.item.trackingMode,
        branchId: first.branch.id,
        branchName: first.branch.name,
        qtyOnHand: totalOnHand.toFixed(4),
        qtyReserved: totalReserved.toFixed(4),
        qtyAvailable: qtyAvailable.toFixed(4),
        ...(canViewCost
          ? {
              averageCost: avgCost.toFixed(4),
              totalValue: weightedCostSum.toFixed(4),
            }
          : {}),
        reorderPoint: rule?.reorderPoint.toString() ?? null,
        minLevel: rule?.minLevel.toString() ?? null,
        maxLevel: rule?.maxLevel.toString() ?? null,
        status: computedStatus,
        nextExpiryDate: nextExpiry?.toISOString() ?? null,
        daysToNextExpiry: days,
        lotCount,
      }
    })

    if (status) items = items.filter((i) => i.status === status)

    items.sort((a, b) => (STATUS_ORDER[a.status] ?? 4) - (STATUS_ORDER[b.status] ?? 4))

    const total = items.length
    const paged = items.slice((page - 1) * pageSize, page * pageSize)

    return ok({ items: paged, total, page, pageSize })
  } catch (e) {
    return err(e)
  }
}
