import type { Metadata } from 'next'
import Link from 'next/link'
import { Download } from 'lucide-react'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { branchScope } from '@/lib/scope'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'PO Suggestions — WIND CLINIC Stock' }

interface Props {
  searchParams: Promise<{ branchId?: string }>
}

export default async function PoSuggestionsPage({ searchParams }: Props) {
  const sp = await searchParams
  const session = await getSession()
  const isManager = session.user.role === 'BRANCH_MANAGER'
  const branchId = branchScope(session, sp.branchId)

  const [rules, stockRows, branches] = await Promise.all([
    db.reorderRule.findMany({
      where: { isActive: true, ...(branchId ? { branchId } : {}) },
      include: { item: { include: { category: true } }, branch: true },
    }),
    db.stockOnHand.findMany({
      where: { ...(branchId ? { branchId } : {}), item: { isActive: true, deletedAt: null } },
    }),
    isManager
      ? db.branch.findMany({ where: { isActive: true }, orderBy: { code: 'asc' } })
      : Promise.resolve([]),
  ])

  // Build stock map
  const stockMap = new Map<string, Decimal>()
  for (const row of stockRows) {
    const key = `${row.itemId}:${row.branchId}`
    const prev = stockMap.get(key) ?? new Decimal(0)
    stockMap.set(key, prev.plus(row.qtyOnHand).minus(row.qtyReserved))
  }

  // Identify low stock
  const lowItems = rules.flatMap((rule) => {
    const qty = stockMap.get(`${rule.itemId}:${rule.branchId}`) ?? new Decimal(0)
    const rop = new Decimal(rule.reorderPoint.toString())
    if (qty.gte(rop)) return []
    return [{
      itemId: rule.itemId,
      sku: rule.item.sku,
      name: rule.item.name,
      categoryName: rule.item.category.name,
      baseUom: rule.item.baseUom,
      branchId: rule.branchId,
      branchName: rule.branch.name,
      qtyAvailable: qty,
      reorderPoint: rop,
      maxLevel: new Decimal(rule.maxLevel.toString()),
      suggestedQty: new Decimal(rule.maxLevel.toString()).minus(qty),
      leadTimeDays: rule.leadTimeDays,
    }]
  })

  // Find last supplier per item+branch
  const itemIds = [...new Set(lowItems.map((i) => i.itemId))]
  const branchIds = [...new Set(lowItems.map((i) => i.branchId))]

  const lastReceipts =
    itemIds.length > 0
      ? await db.goodsReceipt.findMany({
          where: {
            branchId: { in: branchIds },
            lines: { some: { itemId: { in: itemIds } } },
          },
          include: {
            supplier: true,
            lines: { where: { itemId: { in: itemIds } }, select: { itemId: true } },
          },
          orderBy: { receivedDate: 'desc' },
        })
      : []

  const supplierMap = new Map<string, { id: string; name: string }>()
  for (const receipt of lastReceipts) {
    for (const line of receipt.lines) {
      const key = `${line.itemId}:${receipt.branchId}`
      if (!supplierMap.has(key)) {
        supplierMap.set(key, { id: receipt.supplier.id, name: receipt.supplier.name })
      }
    }
  }

  // Group by supplier
  type Group = {
    supplierId: string | null
    supplierName: string
    items: typeof lowItems
  }

  const groupMap = new Map<string, Group>()
  for (const item of lowItems) {
    const sup = supplierMap.get(`${item.itemId}:${item.branchId}`)
    const gKey = sup?.id ?? '__none__'
    if (!groupMap.has(gKey)) {
      groupMap.set(gKey, {
        supplierId: sup?.id ?? null,
        supplierName: sup?.name ?? 'No Supplier on Record',
        items: [],
      })
    }
    groupMap.get(gKey)!.items.push(item)
  }

  const groups = Array.from(groupMap.values()).sort((a, b) =>
    a.supplierName.localeCompare(b.supplierName),
  )

  const csvParams = new URLSearchParams({ format: 'csv', ...(branchId ? { branchId } : {}) })

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-medium">PO Suggestions</h1>
          <p className="text-xs text-muted-foreground">
            {lowItems.length} item{lowItems.length !== 1 ? 's' : ''} below reorder point ·{' '}
            {groups.length} supplier{groups.length !== 1 ? 's' : ''}
          </p>
        </div>
        <div className="flex gap-2 items-center">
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
              <button type="submit" className="h-8 rounded-md border px-2 text-xs hover:bg-accent">
                Go
              </button>
            </form>
          )}
          <Link href={`/api/alerts/po-suggestions?${csvParams}`}>
            <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5">
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
          </Link>
        </div>
      </div>

      {lowItems.length === 0 ? (
        <div className="rounded-md border border-dashed p-10 text-center">
          <p className="text-sm text-muted-foreground">All items are above their reorder point.</p>
          <Link href="/alerts" className="mt-2 inline-block text-xs text-blue-600 hover:underline">
            Back to Alerts
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <div key={group.supplierId ?? '__none__'} className="overflow-x-auto rounded-md border">
              <div className="flex items-center justify-between border-b bg-muted/30 px-3 py-2">
                <span className="text-xs font-medium">
                  {group.supplierName}
                </span>
                <span className="text-[10px] text-muted-foreground">
                  {group.items.length} line{group.items.length !== 1 ? 's' : ''}
                </span>
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b bg-muted/10">
                    <th className="text-left px-3 py-2 font-medium">SKU / Item</th>
                    {isManager && <th className="text-left px-3 py-2 font-medium">Branch</th>}
                    <th className="text-left px-3 py-2 font-medium hidden sm:table-cell">Category</th>
                    <th className="text-right px-3 py-2 font-medium">Available</th>
                    <th className="text-right px-3 py-2 font-medium hidden md:table-cell">ROP</th>
                    <th className="text-right px-3 py-2 font-medium hidden md:table-cell">Max</th>
                    <th className="text-right px-3 py-2 font-medium">Suggest Qty</th>
                    <th className="text-right px-3 py-2 font-medium hidden lg:table-cell">Lead</th>
                  </tr>
                </thead>
                <tbody>
                  {group.items.map((item) => (
                    <tr
                      key={`${item.itemId}:${item.branchId}`}
                      className="border-b last:border-0 hover:bg-muted/10"
                    >
                      <td className="px-3 py-2">
                        <Link
                          href={`/inventory/stock/${item.itemId}`}
                          className="hover:underline"
                        >
                          <div className="font-medium max-w-[180px] truncate">{item.name}</div>
                          <div className="text-[10px] text-muted-foreground font-mono">
                            {item.sku}
                          </div>
                        </Link>
                      </td>
                      {isManager && (
                        <td className="px-3 py-2 text-muted-foreground">{item.branchName}</td>
                      )}
                      <td className="px-3 py-2 text-muted-foreground hidden sm:table-cell">
                        {item.categoryName}
                      </td>
                      <td className={`px-3 py-2 text-right tabular-nums font-semibold ${item.qtyAvailable.lte(0) ? 'text-red-700' : 'text-amber-700'}`}>
                        {item.qtyAvailable.toFixed(0)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-muted-foreground hidden md:table-cell">
                        {item.reorderPoint.toFixed(0)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-muted-foreground hidden md:table-cell">
                        {item.maxLevel.toFixed(0)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-blue-700 font-semibold">
                        {item.suggestedQty.toFixed(0)} {item.baseUom.toLowerCase()}
                      </td>
                      <td className="px-3 py-2 text-right text-muted-foreground hidden lg:table-cell">
                        {item.leadTimeDays}d
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
