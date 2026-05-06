import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { branchScope } from '@/lib/scope'
import { formatQty, formatDate } from '@/lib/format'
import { computeStockStatus, daysToExpiry, STATUS_ORDER } from '@/lib/stock'
import { StatusBadge } from '@/components/stock/status-badge'
import { StockFilterBar } from '@/components/stock/stock-filter-bar'
import { EmptyState } from '@/components/ui/empty-state'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Plus } from 'lucide-react'
import type { StockStatus } from '@/lib/stock'

export const metadata: Metadata = { title: 'Stock Overview' }

export default async function StockPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const params = await searchParams
  const session = await getSession()
  const isManager = session.user.role === 'BRANCH_MANAGER'
  const branchId = branchScope(session, params.branchId)

  const [categories, branches] = await Promise.all([
    db.itemCategory.findMany({ orderBy: { name: 'asc' } }),
    isManager ? db.branch.findMany({ where: { isActive: true }, orderBy: { code: 'asc' } }) : Promise.resolve([]),
  ])

  const q = params.q
  const categoryId = params.categoryId
  const statusFilter = params.status as StockStatus | undefined
  const lotTrackedOnly = params.lotTrackedOnly === 'true'
  const page = Math.max(1, parseInt(params.page ?? '1'))
  const pageSize = 25

  const rows = await db.stockOnHand.findMany({
    where: {
      ...(branchId ? { branchId } : {}),
      item: {
        isActive: true,
        deletedAt: null,
        ...(categoryId ? { categoryId } : {}),
        ...(lotTrackedOnly ? { trackingMode: { not: 'NONE' } } : {}),
        ...(q ? { OR: [{ name: { contains: q } }, { sku: { contains: q } }, { brand: { contains: q } }] } : {}),
      },
    },
    include: {
      item: { include: { category: true } },
      lot: true,
      branch: true,
    },
  })

  const rules = await db.reorderRule.findMany({
    where: { isActive: true, ...(branchId ? { branchId } : {}) },
  })
  const ruleMap = new Map(rules.map((r) => [`${r.itemId}:${r.branchId}`, r]))

  const groups = new Map<string, typeof rows>()
  for (const row of rows) {
    const key = `${row.itemId}:${row.branchId}`
    const g = groups.get(key)
    if (g) g.push(row)
    else groups.set(key, [row])
  }

  let items = Array.from(groups.entries()).map(([key, g]) => {
    const first = g[0]
    let totalOnHand = new Decimal(0)
    let totalReserved = new Decimal(0)
    let weightedCostSum = new Decimal(0)
    let nextExpiry: Date | null = null
    const lotsForStatus: Array<{ expiryDate: Date; qtyOnHand: Decimal }> = []

    for (const row of g) {
      const qty = new Decimal(row.qtyOnHand.toString())
      const res = new Decimal(row.qtyReserved.toString())
      totalOnHand = totalOnHand.plus(qty)
      totalReserved = totalReserved.plus(res)
      weightedCostSum = weightedCostSum.plus(qty.times(row.averageCost))
      if (row.lot) {
        lotsForStatus.push({ expiryDate: row.lot.expiryDate, qtyOnHand: qty })
        if (qty.gt(0) && (!nextExpiry || row.lot.expiryDate < nextExpiry)) {
          nextExpiry = row.lot.expiryDate
        }
      }
    }

    const qtyAvailable = totalOnHand.minus(totalReserved)
    const rule = ruleMap.get(key)
    const status = computeStockStatus(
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
      baseUom: first.item.baseUom,
      branchId: first.branch.id,
      branchName: first.branch.name,
      qtyOnHand: totalOnHand,
      qtyReserved: totalReserved,
      qtyAvailable,
      averageCost: totalOnHand.gt(0) ? weightedCostSum.div(totalOnHand) : new Decimal(0),
      reorderPoint: rule ? new Decimal(rule.reorderPoint.toString()) : null,
      status,
      nextExpiryDate: nextExpiry,
      daysToNextExpiry: days,
      lotCount: g.filter((r) => r.lot).length,
    }
  })

  if (statusFilter) items = items.filter((i) => i.status === statusFilter)
  items.sort((a, b) => (STATUS_ORDER[a.status] ?? 4) - (STATUS_ORDER[b.status] ?? 4))

  const total = items.length
  const paged = items.slice((page - 1) * pageSize, page * pageSize)
  const totalPages = Math.ceil(total / pageSize)

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-medium">Stock Overview</h1>
          <p className="text-xs text-muted-foreground">{total} positions</p>
        </div>
        <Button size="sm" className="h-7 text-xs gap-1" disabled>
          <Plus className="h-3 w-3" /> Receive
        </Button>
      </div>

      <Suspense fallback={null}>
        <StockFilterBar
          categories={categories}
          branches={branches}
          showBranchFilter={isManager}
        />
      </Suspense>

      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b bg-muted/30">
              <th className="text-left px-3 py-2 font-medium">SKU / Name</th>
              {isManager && <th className="text-left px-3 py-2 font-medium">Branch</th>}
              <th className="text-left px-3 py-2 font-medium hidden lg:table-cell">Category</th>
              <th className="text-right px-3 py-2 font-medium">On Hand</th>
              <th className="text-right px-3 py-2 font-medium hidden md:table-cell">Reserved</th>
              <th className="text-right px-3 py-2 font-medium font-semibold">Available</th>
              <th className="text-right px-3 py-2 font-medium hidden lg:table-cell text-muted-foreground">ROP</th>
              <th className="text-left px-3 py-2 font-medium">Status</th>
              <th className="text-right px-3 py-2 font-medium hidden xl:table-cell">Next Expiry</th>
            </tr>
          </thead>
          <tbody>
            {paged.length === 0 && (
              <tr>
                <td colSpan={9} className="py-12">
                  <EmptyState
                    title="No items match these filters"
                    description="Try adjusting your search or filter criteria, or record a new goods receipt."
                    action={
                      <Link href="/movements/receipts/new">
                        <Button size="sm" variant="outline">
                          <Plus className="h-4 w-4 mr-1" />Record Receipt
                        </Button>
                      </Link>
                    }
                  />
                </td>
              </tr>
            )}
            {paged.map((item) => (
              <tr
                key={`${item.itemId}:${item.branchId}`}
                className={cn(
                  'border-b last:border-0 hover:bg-accent/30 transition-colors',
                  item.status === 'EXPIRED' && 'bg-red-50/50',
                  item.status === 'EXPIRING' && 'bg-amber-50/30',
                )}
              >
                <td className="px-3 py-2">
                  <Link
                    href={`/inventory/stock/${item.itemId}`}
                    className="hover:underline"
                  >
                    <div className="font-mono text-[11px] text-muted-foreground">{item.sku}</div>
                    <div className="font-medium max-w-[180px] truncate">{item.name}</div>
                    {item.brand && (
                      <div className="text-[10px] text-muted-foreground">{item.brand}</div>
                    )}
                  </Link>
                </td>
                {isManager && (
                  <td className="px-3 py-2 text-muted-foreground">{item.branchName}</td>
                )}
                <td className="px-3 py-2 text-muted-foreground hidden lg:table-cell">
                  {item.categoryName}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatQty(item.qtyOnHand, item.baseUom)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-muted-foreground hidden md:table-cell">
                  {formatQty(item.qtyReserved)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums font-semibold">
                  {formatQty(item.qtyAvailable, item.baseUom)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-muted-foreground hidden lg:table-cell">
                  {item.reorderPoint ? formatQty(item.reorderPoint) : '—'}
                </td>
                <td className="px-3 py-2">
                  <StatusBadge status={item.status} />
                </td>
                <td className="px-3 py-2 text-right hidden xl:table-cell">
                  {item.nextExpiryDate ? (
                    <span
                      className={cn(
                        'text-[11px]',
                        (item.daysToNextExpiry ?? 999) < 0
                          ? 'text-red-700 font-medium'
                          : (item.daysToNextExpiry ?? 999) <= 7
                            ? 'text-orange-600'
                            : 'text-muted-foreground',
                      )}
                    >
                      {formatDate(item.nextExpiryDate)}
                      {item.daysToNextExpiry !== null && (
                        <span className="ml-1">
                          ({item.daysToNextExpiry < 0 ? 'expired' : `${item.daysToNextExpiry}d`})
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground">
            Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
          </span>
          <div className="flex gap-1">
            {page > 1 && (
              <Link
                href={`?${new URLSearchParams({ ...params, page: String(page - 1) }).toString()}`}
                className="px-2 py-1 rounded border hover:bg-accent"
              >
                Previous
              </Link>
            )}
            {page < totalPages && (
              <Link
                href={`?${new URLSearchParams({ ...params, page: String(page + 1) }).toString()}`}
                className="px-2 py-1 rounded border hover:bg-accent"
              >
                Next
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
