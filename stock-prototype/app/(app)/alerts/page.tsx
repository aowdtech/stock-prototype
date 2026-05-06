import type { Metadata } from 'next'
import Link from 'next/link'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { branchScope } from '@/lib/scope'
import { formatDate } from '@/lib/format'
import { daysToExpiry, lotSeverity } from '@/lib/stock'
import { EmptyState } from '@/components/ui/empty-state'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { ShoppingCart, PackageSearch } from 'lucide-react'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Alerts' }

const SEVERITY_CLASSES: Record<string, string> = {
  expired: 'text-red-700 bg-red-50 border-red-200',
  critical: 'text-orange-700 bg-orange-50 border-orange-200',
  warning: 'text-amber-700 bg-amber-50 border-amber-200',
  healthy: 'text-green-700 bg-green-50 border-green-200',
}

export default async function AlertsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const params = await searchParams
  const session = await getSession()
  const isManager = session.user.role === 'BRANCH_MANAGER'
  const branchId = branchScope(session, params.branchId)
  const tab = params.tab ?? 'low-stock'

  const in30Days = new Date(Date.now() + 30 * 86400000)
  const branchFilter = branchId ? { branchId } : {}

  // Low stock data
  const rules = await db.reorderRule.findMany({
    where: { isActive: true, ...branchFilter },
    include: { item: { include: { category: true } }, branch: true },
  })
  const stockRows = await db.stockOnHand.findMany({
    where: { ...branchFilter, item: { isActive: true, deletedAt: null } },
  })
  const stockByKey = new Map<string, Decimal>()
  for (const row of stockRows) {
    const key = `${row.itemId}:${row.branchId}`
    const prev = stockByKey.get(key) ?? new Decimal(0)
    stockByKey.set(key, prev.plus(row.qtyOnHand).minus(row.qtyReserved))
  }

  type LowStockItem = {
    itemId: string
    sku: string
    name: string
    categoryName: string
    branchId: string
    branchName: string
    qtyAvailable: Decimal
    reorderPoint: Decimal
    minLevel: Decimal
    maxLevel: Decimal
    suggestedQty: Decimal
    leadTimeDays: number
    isOut: boolean
  }

  const lowStockItems: LowStockItem[] = rules.flatMap((r) => {
    const qty = stockByKey.get(`${r.itemId}:${r.branchId}`) ?? new Decimal(0)
    const rop = new Decimal(r.reorderPoint.toString())
    if (qty.gte(rop)) return []
    const suggestedQty = new Decimal(r.maxLevel.toString()).minus(qty)
    return [{
      itemId: r.itemId,
      sku: r.item.sku,
      name: r.item.name,
      categoryName: r.item.category.name,
      branchId: r.branchId,
      branchName: r.branch.name,
      qtyAvailable: qty,
      reorderPoint: rop,
      minLevel: new Decimal(r.minLevel.toString()),
      maxLevel: new Decimal(r.maxLevel.toString()),
      suggestedQty,
      leadTimeDays: r.leadTimeDays,
      isOut: qty.lte(0),
    }]
  })

  lowStockItems.sort((a, b) => (a.isOut === b.isOut ? 0 : a.isOut ? -1 : 1))

  // Expiring data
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
        where: branchId ? { branchId, qtyOnHand: { gt: 0 } } : { qtyOnHand: { gt: 0 } },
        include: { branch: true },
      },
    },
    orderBy: { expiryDate: 'asc' },
  })

  const expiringMapped = expiringLots.map((lot) => {
    const days = daysToExpiry(lot.expiryDate)
    const sev = lotSeverity(days)
    const totalQty = lot.stockOnHand.reduce(
      (sum, s) => sum + parseFloat(s.qtyOnHand.toString()),
      0,
    )
    return {
      lotId: lot.id,
      lotNumber: lot.lotNumber,
      itemId: lot.itemId,
      itemName: lot.item.name,
      branches: lot.stockOnHand.map((s) => s.branch.name).join(', '),
      qtyOnHand: totalQty,
      expiryDate: lot.expiryDate,
      days,
      sev,
    }
  })

  const branches = isManager
    ? await db.branch.findMany({ where: { isActive: true }, orderBy: { code: 'asc' } })
    : []

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-medium">Alerts</h1>
          <p className="text-xs text-muted-foreground">
            {lowStockItems.length} low stock · {expiringMapped.length} expiring within 30d
          </p>
        </div>
        {isManager && (
          <form method="get" className="flex gap-1">
            <select
              name="branchId"
              defaultValue={branchId ?? ''}
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="">All branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <input type="hidden" name="tab" value={tab} />
            <button
              type="submit"
              className="h-8 rounded-md border px-2 text-xs hover:bg-accent"
            >
              Go
            </button>
          </form>
        )}
      </div>

      <Tabs defaultValue={tab}>
        <TabsList className="h-8">
          <TabsTrigger value="low-stock" className="text-xs h-7">
            Low Stock
            {lowStockItems.length > 0 && (
              <span className="ml-1.5 rounded bg-amber-100 px-1 text-amber-700 text-[10px] font-medium">
                {lowStockItems.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="expiring" className="text-xs h-7">
            Expiring
            {expiringMapped.length > 0 && (
              <span className="ml-1.5 rounded bg-orange-100 px-1 text-orange-700 text-[10px] font-medium">
                {expiringMapped.length}
              </span>
            )}
          </TabsTrigger>
        </TabsList>

        {/* Low Stock Tab */}
        <TabsContent value="low-stock" className="mt-3">
          {lowStockItems.length === 0 ? (
            <EmptyState
              title="No low-stock items"
              description="All items are above their reorder point. View PO suggestions to plan ahead."
              action={
                <Link href="/alerts/po-suggestions">
                  <Button size="sm" variant="outline">
                    <ShoppingCart className="h-4 w-4 mr-1" />View PO Suggestions
                  </Button>
                </Link>
              }
            />
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b bg-muted/30">
                    <th className="text-left px-3 py-2 font-medium">Item</th>
                    {isManager && <th className="text-left px-3 py-2 font-medium">Branch</th>}
                    <th className="text-right px-3 py-2 font-medium">Available</th>
                    <th className="text-right px-3 py-2 font-medium hidden md:table-cell">ROP</th>
                    <th className="text-right px-3 py-2 font-medium hidden md:table-cell">Max</th>
                    <th className="text-right px-3 py-2 font-medium">Suggest Order</th>
                    <th className="text-right px-3 py-2 font-medium hidden lg:table-cell">Lead</th>
                    <th className="text-left px-3 py-2 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {lowStockItems.map((item) => (
                    <tr
                      key={`${item.itemId}:${item.branchId}`}
                      className={cn(
                        'border-b last:border-0',
                        item.isOut ? 'bg-red-50/30' : 'bg-amber-50/20',
                      )}
                    >
                      <td className="px-3 py-2">
                        <Link
                          href={`/inventory/stock/${item.itemId}`}
                          className="hover:underline"
                        >
                          <div className="font-medium max-w-[160px] truncate">{item.name}</div>
                          <div className="text-[10px] text-muted-foreground font-mono">
                            {item.sku}
                          </div>
                        </Link>
                      </td>
                      {isManager && (
                        <td className="px-3 py-2 text-muted-foreground">{item.branchName}</td>
                      )}
                      <td
                        className={cn(
                          'px-3 py-2 text-right tabular-nums font-semibold',
                          item.isOut ? 'text-red-700' : 'text-amber-700',
                        )}
                      >
                        {item.qtyAvailable.toFixed(0)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-muted-foreground hidden md:table-cell">
                        {item.reorderPoint.toFixed(0)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-muted-foreground hidden md:table-cell">
                        {item.maxLevel.toFixed(0)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-blue-700 font-medium">
                        {item.suggestedQty.toFixed(0)}
                      </td>
                      <td className="px-3 py-2 text-right text-muted-foreground hidden lg:table-cell">
                        {item.leadTimeDays}d
                      </td>
                      <td className="px-3 py-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 text-[11px]"
                          disabled
                        >
                          Order (Phase 6)
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>

        {/* Expiring Tab */}
        <TabsContent value="expiring" className="mt-3">
          {expiringMapped.length === 0 ? (
            <EmptyState
              title="No expiring lots"
              description="No lots expire within 30 days. Check the lots page for full expiry details."
              action={
                <Link href="/inventory/lots">
                  <Button size="sm" variant="outline">
                    <PackageSearch className="h-4 w-4 mr-1" />View All Lots
                  </Button>
                </Link>
              }
            />
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b bg-muted/30">
                    <th className="text-left px-3 py-2 font-medium">Lot</th>
                    <th className="text-left px-3 py-2 font-medium">Item</th>
                    <th className="text-left px-3 py-2 font-medium hidden md:table-cell">Location</th>
                    <th className="text-right px-3 py-2 font-medium">Qty</th>
                    <th className="text-right px-3 py-2 font-medium">Expiry</th>
                    <th className="text-right px-3 py-2 font-medium">Days</th>
                    <th className="text-left px-3 py-2 font-medium">Severity</th>
                    <th className="text-left px-3 py-2 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {expiringMapped.map((lot) => (
                    <tr
                      key={lot.lotId}
                      className={cn(
                        'border-b last:border-0',
                        lot.sev === 'expired' && 'bg-red-50/30',
                        lot.sev === 'critical' && 'bg-amber-50/20',
                      )}
                    >
                      <td className="px-3 py-2 font-mono text-[11px]">{lot.lotNumber}</td>
                      <td className="px-3 py-2">
                        <Link
                          href={`/inventory/stock/${lot.itemId}`}
                          className="hover:underline font-medium max-w-[160px] truncate block"
                        >
                          {lot.itemName}
                        </Link>
                      </td>
                      <td className="px-3 py-2 text-muted-foreground hidden md:table-cell">
                        {lot.branches}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{lot.qtyOnHand.toFixed(0)}</td>
                      <td className="px-3 py-2 text-right">{formatDate(lot.expiryDate)}</td>
                      <td
                        className={cn(
                          'px-3 py-2 text-right tabular-nums font-semibold',
                          lot.days < 0 ? 'text-red-700' : lot.days <= 7 ? 'text-orange-600' : 'text-amber-600',
                        )}
                      >
                        {lot.days < 0 ? `${lot.days}` : `${lot.days}d`}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={cn(
                            'inline-flex rounded border px-1.5 py-0.5 text-[10px] font-medium capitalize',
                            SEVERITY_CLASSES[lot.sev],
                          )}
                        >
                          {lot.sev}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 text-[11px]"
                          disabled
                        >
                          {lot.sev === 'expired' ? 'Write-off' : 'Issue / Transfer'}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}
