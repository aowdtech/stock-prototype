import type { Metadata } from 'next'
import Link from 'next/link'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { branchScope } from '@/lib/scope'
import { formatMoney, formatDateTime } from '@/lib/format'
import { daysToExpiry } from '@/lib/stock'
import { MovementTypeBadge } from '@/components/stock/movement-type-badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Package,
  AlertTriangle,
  TrendingDown,
  Clock,
  ArrowRight,
  Plus,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Dashboard' }

export default async function DashboardPage() {
  const session = await getSession()
  const branchId = branchScope(session)
  const canViewCost = session.user.role === 'BRANCH_MANAGER'
  const branchFilter = branchId ? { branchId } : {}

  const today = new Date().toLocaleDateString('th-TH', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'Asia/Bangkok',
  })

  // KPIs
  const [stockRows, rules, expiringCount] = await Promise.all([
    db.stockOnHand.findMany({
      where: { ...branchFilter, item: { isActive: true, deletedAt: null } },
    }),
    db.reorderRule.findMany({ where: { isActive: true, ...branchFilter } }),
    db.lot.count({
      where: {
        expiryDate: { lte: new Date(Date.now() + 30 * 86400000) },
        status: { notIn: ['DEPLETED', 'RECALLED'] },
        stockOnHand: branchId
          ? { some: { branchId, qtyOnHand: { gt: 0 } } }
          : { some: { qtyOnHand: { gt: 0 } } },
      },
    }),
  ])

  let stockValue = new Decimal(0)
  const itemsWithStock = new Set<string>()
  const stockByKey = new Map<string, Decimal>()
  for (const row of stockRows) {
    const qty = new Decimal(row.qtyOnHand.toString())
    const res = new Decimal(row.qtyReserved.toString())
    if (qty.gt(0)) {
      itemsWithStock.add(row.itemId)
      stockValue = stockValue.plus(qty.times(row.averageCost))
    }
    const key = `${row.itemId}:${row.branchId}`
    stockByKey.set(key, (stockByKey.get(key) ?? new Decimal(0)).plus(qty).minus(res))
  }
  const lowStockCount = rules.filter((r) =>
    (stockByKey.get(`${r.itemId}:${r.branchId}`) ?? new Decimal(0)).lt(r.reorderPoint),
  ).length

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

  // Alerts
  const alertItems = rules
    .map((r) => ({ rule: r, qty: stockByKey.get(`${r.itemId}:${r.branchId}`) ?? new Decimal(0) }))
    .filter(({ rule, qty }) => qty.lt(rule.reorderPoint))

  const itemIds = alertItems.map((x) => x.rule.itemId)
  const itemMetas = await db.item.findMany({
    where: { id: { in: itemIds } },
    select: { id: true, name: true },
  })
  const itemMetaMap = new Map(itemMetas.map((i) => [i.id, i]))

  const branchIds = alertItems.map((x) => x.rule.branchId)
  const branchMetas = await db.branch.findMany({
    where: { id: { in: branchIds } },
    select: { id: true, name: true },
  })
  const branchMetaMap = new Map(branchMetas.map((b) => [b.id, b]))

  const expiringLots = await db.lot.findMany({
    where: {
      expiryDate: { lte: new Date(Date.now() + 30 * 86400000) },
      status: { notIn: ['DEPLETED', 'RECALLED'] },
      stockOnHand: branchId
        ? { some: { branchId, qtyOnHand: { gt: 0 } } }
        : { some: { qtyOnHand: { gt: 0 } } },
    },
    include: { item: true, stockOnHand: { include: { branch: true } } },
    orderBy: { expiryDate: 'asc' },
    take: 3,
  })

  const alerts = [
    ...alertItems.slice(0, 3).map(({ rule, qty }) => ({
      type: 'LOW_STOCK',
      severity: qty.lte(0) ? ('danger' as const) : ('warn' as const),
      title: itemMetaMap.get(rule.itemId)?.name ?? rule.itemId,
      sub: `${qty.toFixed(0)} available · ${branchMetaMap.get(rule.branchId)?.name ?? ''}`,
      href: '/alerts?tab=low-stock',
    })),
    ...expiringLots.map((lot) => {
      const days = daysToExpiry(lot.expiryDate)
      const branch = lot.stockOnHand[0]?.branch?.name ?? ''
      return {
        type: 'EXPIRING',
        severity: days <= 7 ? ('danger' as const) : ('warn' as const),
        title: `${lot.item.name} — Lot ${lot.lotNumber}`,
        sub: `${days < 0 ? 'Expired' : `Expires in ${days}d`} · ${branch}`,
        href: '/inventory/lots',
      }
    }),
  ].slice(0, 5)

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-lg font-medium">Dashboard</h1>
          <p className="text-xs text-muted-foreground">{today}</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" className="h-7 text-xs gap-1" disabled>
            <Plus className="h-3 w-3" /> Receive goods
          </Button>
          <Button size="sm" variant="outline" className="h-7 text-xs gap-1" disabled>
            <Plus className="h-3 w-3" /> Transfer
          </Button>
        </div>
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="py-3">
          <CardContent className="px-4">
            <div className="flex items-center gap-2">
              <Package className="h-4 w-4 text-muted-foreground shrink-0" />
              <span className="text-xs text-muted-foreground">Stock Value</span>
            </div>
            <div className="mt-1 text-xl font-semibold">
              {canViewCost ? formatMoney(stockValue.toString()) : '—'}
            </div>
            {!canViewCost && (
              <div className="text-[10px] text-muted-foreground">Hidden (Officer)</div>
            )}
          </CardContent>
        </Card>

        <Card className="py-3">
          <CardContent className="px-4">
            <div className="flex items-center gap-2">
              <Package className="h-4 w-4 text-muted-foreground shrink-0" />
              <span className="text-xs text-muted-foreground">Total SKUs</span>
            </div>
            <div className="mt-1 text-xl font-semibold">{itemsWithStock.size}</div>
            <div className="text-[10px] text-muted-foreground">items with stock</div>
          </CardContent>
        </Card>

        <Card className="py-3">
          <CardContent className="px-4">
            <Link href="/alerts?tab=low-stock" className="group">
              <div className="flex items-center gap-2">
                <TrendingDown className="h-4 w-4 text-amber-500 shrink-0" />
                <span className="text-xs text-muted-foreground group-hover:text-foreground">
                  Low Stock
                </span>
              </div>
              <div className="mt-1 text-xl font-semibold text-amber-600">{lowStockCount}</div>
              <div className="text-[10px] text-muted-foreground">below reorder point</div>
            </Link>
          </CardContent>
        </Card>

        <Card className="py-3">
          <CardContent className="px-4">
            <Link href="/alerts?tab=expiring" className="group">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-orange-500 shrink-0" />
                <span className="text-xs text-muted-foreground group-hover:text-foreground">
                  Expiring
                </span>
              </div>
              <div className="mt-1 text-xl font-semibold text-orange-600">{expiringCount}</div>
              <div className="text-[10px] text-muted-foreground">lots within 30 days</div>
            </Link>
          </CardContent>
        </Card>
      </div>

      {/* Body */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-5">
        {/* Recent movements (60%) */}
        <Card className="lg:col-span-3">
          <CardHeader className="flex flex-row items-center justify-between py-3 px-4">
            <CardTitle className="text-sm">Recent Movements</CardTitle>
            <Link
              href="/movements"
              className="text-[11px] text-muted-foreground hover:text-foreground flex items-center gap-0.5"
            >
              View all <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            {recentMovements.length === 0 ? (
              <p className="px-4 py-4 text-xs text-muted-foreground">No movements yet.</p>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="text-left px-4 py-2 font-medium">Time</th>
                    <th className="text-left px-4 py-2 font-medium">Type</th>
                    <th className="text-left px-4 py-2 font-medium">Item</th>
                    <th className="text-right px-4 py-2 font-medium">Qty</th>
                    <th className="text-left px-4 py-2 font-medium hidden sm:table-cell">By</th>
                  </tr>
                </thead>
                <tbody>
                  {recentMovements.map((m) => {
                    const isPositive = m.qtyDelta.gt(0)
                    return (
                      <tr key={m.id.toString()} className="border-b last:border-0 hover:bg-accent/30">
                        <td className="px-4 py-2 text-muted-foreground whitespace-nowrap">
                          {formatDateTime(m.occurredAt)}
                        </td>
                        <td className="px-4 py-2">
                          <MovementTypeBadge type={m.type} />
                        </td>
                        <td className="px-4 py-2 max-w-[140px] truncate">{m.item.name}</td>
                        <td
                          className={cn(
                            'px-4 py-2 text-right font-mono tabular-nums',
                            isPositive ? 'text-green-700' : 'text-red-700',
                          )}
                        >
                          {isPositive ? '+' : ''}
                          {parseFloat(m.qtyDelta.toString()).toFixed(0)}
                        </td>
                        <td className="px-4 py-2 text-muted-foreground hidden sm:table-cell truncate max-w-[80px]">
                          {m.createdBy.fullName.split(' ')[0]}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        {/* Alerts feed (40%) */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between py-3 px-4">
            <CardTitle className="text-sm">Alerts</CardTitle>
            <Link
              href="/alerts"
              className="text-[11px] text-muted-foreground hover:text-foreground flex items-center gap-0.5"
            >
              View all <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="px-4 pb-4 space-y-2">
            {alerts.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4">No alerts. All good!</p>
            ) : (
              alerts.map((a, i) => (
                <Link
                  key={i}
                  href={a.href}
                  className={cn(
                    'block rounded border-l-2 px-3 py-2 text-xs hover:bg-accent/40',
                    a.severity === 'danger' ? 'border-red-500' : 'border-amber-400',
                  )}
                >
                  <div className="flex items-start gap-1">
                    <AlertTriangle
                      className={cn(
                        'h-3 w-3 mt-0.5 shrink-0',
                        a.severity === 'danger' ? 'text-red-500' : 'text-amber-500',
                      )}
                    />
                    <div className="min-w-0">
                      <div className="font-medium truncate">{a.title}</div>
                      <div className="text-muted-foreground">{a.sub}</div>
                    </div>
                  </div>
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
