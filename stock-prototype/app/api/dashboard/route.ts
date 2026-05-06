import { type NextRequest } from 'next/server'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { branchScope } from '@/lib/scope'

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    const sp = req.nextUrl.searchParams
    const branchId = branchScope(session, sp.get('branchId') ?? undefined)
    const canViewCost = session.user.role === 'BRANCH_MANAGER'

    const branchFilter = branchId ? { branchId } : {}

    // KPI: stock value and SKU count
    const stockRows = await db.stockOnHand.findMany({
      where: { ...branchFilter, item: { isActive: true, deletedAt: null } },
      include: { item: true },
    })

    let stockValue = new Decimal(0)
    const itemsWithStock = new Set<string>()
    for (const row of stockRows) {
      if (row.qtyOnHand.gt(0)) {
        itemsWithStock.add(row.itemId)
        stockValue = stockValue.plus(row.qtyOnHand.times(row.averageCost))
      }
    }

    // KPI: low stock count
    const rules = await db.reorderRule.findMany({
      where: { isActive: true, ...branchFilter },
    })
    const stockByItemBranch = new Map<string, Decimal>()
    for (const row of stockRows) {
      const key = `${row.itemId}:${row.branchId}`
      const existing = stockByItemBranch.get(key) ?? new Decimal(0)
      stockByItemBranch.set(key, existing.plus(row.qtyOnHand).minus(row.qtyReserved))
    }
    const lowStockCount = rules.filter((r) => {
      const qty = stockByItemBranch.get(`${r.itemId}:${r.branchId}`) ?? new Decimal(0)
      return qty.lt(r.reorderPoint)
    }).length

    // KPI: expiring count (≤30 days)
    const in30Days = new Date(Date.now() + 30 * 86400000)
    const expiringCount = await db.lot.count({
      where: {
        expiryDate: { lte: in30Days },
        status: { notIn: ['DEPLETED', 'RECALLED'] },
        stockOnHand: branchId
          ? { some: { branchId, qtyOnHand: { gt: 0 } } }
          : { some: { qtyOnHand: { gt: 0 } } },
      },
    })

    // Recent movements
    const recentMovements = await db.stockMovement.findMany({
      where: { ...branchFilter },
      include: {
        item: true,
        branch: true,
        lot: true,
        createdBy: true,
        goodsReceipt: { select: { docNumber: true } },
        stockIssue: { select: { docNumber: true } },
        transfer: { select: { docNumber: true } },
        adjustment: { select: { docNumber: true } },
      },
      orderBy: { occurredAt: 'desc' },
      take: 10,
    })

    const movements = recentMovements.map((m) => ({
      id: m.id.toString(),
      type: m.type,
      occurredAt: m.occurredAt.toISOString(),
      itemName: m.item.name,
      branchName: m.branch.name,
      qtyDelta: m.qtyDelta.toString(),
      lotNumber: m.lot?.lotNumber ?? null,
      docNumber:
        m.goodsReceipt?.docNumber ??
        m.stockIssue?.docNumber ??
        m.transfer?.docNumber ??
        m.adjustment?.docNumber ??
        null,
      createdByName: m.createdBy.fullName,
    }))

    // Alerts feed (top 5 low stock + top 5 expiring)
    const lowStockItems = rules
      .map((r) => ({
        rule: r,
        qty: stockByItemBranch.get(`${r.itemId}:${r.branchId}`) ?? new Decimal(0),
      }))
      .filter(({ rule, qty }) => qty.lt(rule.reorderPoint))
      .slice(0, 5)

    const expiringLots = await db.lot.findMany({
      where: {
        expiryDate: { lte: in30Days },
        status: { notIn: ['DEPLETED', 'RECALLED'] },
        stockOnHand: branchId
          ? { some: { branchId, qtyOnHand: { gt: 0 } } }
          : { some: { qtyOnHand: { gt: 0 } } },
      },
      include: {
        item: true,
        stockOnHand: {
          where: branchId ? { branchId } : {},
          include: { branch: true },
        },
      },
      orderBy: { expiryDate: 'asc' },
      take: 5,
    })

    // Load item names for low stock items
    const lowStockItemIds = lowStockItems.map((x) => x.rule.itemId)
    const lowStockItemMap = await db.item.findMany({
      where: { id: { in: lowStockItemIds } },
      select: { id: true, name: true, sku: true },
    })
    const itemNameMap = new Map(lowStockItemMap.map((i) => [i.id, i]))

    // Load branch names for low stock items
    const lowStockBranchIds = lowStockItems.map((x) => x.rule.branchId)
    const lowStockBranchMap = await db.branch.findMany({
      where: { id: { in: lowStockBranchIds } },
      select: { id: true, name: true },
    })
    const branchNameMap = new Map(lowStockBranchMap.map((b) => [b.id, b]))

    const alerts = [
      ...lowStockItems.map(({ rule, qty }) => {
        const item = itemNameMap.get(rule.itemId)
        const branch = branchNameMap.get(rule.branchId)
        return {
          type: 'LOW_STOCK' as const,
          severity: qty.lte(0) ? 'danger' : 'warn',
          message: `${item?.name ?? rule.itemId} — stock below reorder point`,
          subtext: `${qty.toFixed(0)} available at ${branch?.name ?? rule.branchId}`,
          href: '/alerts?tab=low-stock',
        }
      }),
      ...expiringLots.map((lot) => {
        const days = Math.ceil((lot.expiryDate.getTime() - Date.now()) / 86400000)
        const branch = lot.stockOnHand[0]?.branch?.name ?? ''
        return {
          type: 'EXPIRING' as const,
          severity: days < 0 ? 'danger' : days <= 7 ? 'danger' : 'warn',
          message: `Lot ${lot.lotNumber} (${lot.item.name}) ${days < 0 ? 'expired' : `expires in ${days}d`}`,
          subtext: branch,
          href: '/inventory/lots',
        }
      }),
    ].slice(0, 5)

    return ok({
      kpi: {
        stockValue: canViewCost ? stockValue.toFixed(2) : null,
        totalSkus: itemsWithStock.size,
        lowStockCount,
        expiringCount,
      },
      movements,
      alerts,
    })
  } catch (e) {
    return err(e)
  }
}
