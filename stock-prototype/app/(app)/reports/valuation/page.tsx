import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { formatMoney } from '@/lib/format'
import Link from 'next/link'

export const metadata: Metadata = { title: 'Stock Valuation — WIND CLINIC Stock' }

interface Props {
  searchParams: Promise<{ branchId?: string }>
}

export default async function ValuationPage({ searchParams }: Props) {
  const session = await getSession()
  if (session.user.role !== 'BRANCH_MANAGER') redirect('/dashboard')

  const sp = await searchParams
  const branchId = sp.branchId ?? undefined

  const [branches, stockRows] = await Promise.all([
    db.branch.findMany({ where: { isActive: true }, orderBy: { code: 'asc' } }),
    db.stockOnHand.findMany({
      where: {
        ...(branchId ? { branchId } : {}),
        qtyOnHand: { gt: 0 },
      },
      include: {
        item: { include: { category: { select: { name: true } } } },
        branch: { select: { id: true, name: true, code: true } },
      },
      orderBy: [{ branch: { code: 'asc' } }, { item: { name: 'asc' } }],
    }),
  ])

  // Group by item+branch (sum lots)
  type Row = {
    itemId: string
    sku: string
    itemName: string
    categoryName: string
    branchId: string
    branchName: string
    branchCode: string
    totalQty: Decimal
    avgCost: Decimal
    totalValue: Decimal
  }

  const rowMap = new Map<string, Row>()
  for (const s of stockRows) {
    const key = `${s.itemId}:${s.branchId}`
    const qty = new Decimal(s.qtyOnHand.toString())
    const cost = new Decimal(s.averageCost.toString())
    const value = qty.times(cost)

    if (rowMap.has(key)) {
      const existing = rowMap.get(key)!
      const newQty = existing.totalQty.plus(qty)
      const newValue = existing.totalValue.plus(value)
      existing.totalQty = newQty
      existing.totalValue = newValue
      existing.avgCost = newQty.gt(0) ? newValue.div(newQty) : new Decimal(0)
    } else {
      rowMap.set(key, {
        itemId: s.itemId,
        sku: s.item.sku,
        itemName: s.item.name,
        categoryName: s.item.category.name,
        branchId: s.branchId,
        branchName: s.branch.name,
        branchCode: s.branch.code,
        totalQty: qty,
        avgCost: cost,
        totalValue: value,
      })
    }
  }

  const rows = Array.from(rowMap.values()).sort((a, b) => {
    if (a.branchCode !== b.branchCode) return a.branchCode.localeCompare(b.branchCode)
    return b.totalValue.comparedTo(a.totalValue)
  })

  const grandTotal = rows.reduce((s, r) => s.plus(r.totalValue), new Decimal(0))

  // Group by branch for subtotals
  const byBranch = new Map<string, { name: string; rows: typeof rows; subtotal: Decimal }>()
  for (const r of rows) {
    if (!byBranch.has(r.branchId)) {
      byBranch.set(r.branchId, { name: r.branchName, rows: [], subtotal: new Decimal(0) })
    }
    const g = byBranch.get(r.branchId)!
    g.rows.push(r)
    g.subtotal = g.subtotal.plus(r.totalValue)
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-medium">Stock Valuation</h1>
          <p className="text-xs text-muted-foreground">
            Current on-hand value at weighted average cost ·{' '}
            <span className="font-medium">{formatMoney(grandTotal.toFixed(2))}</span>
          </p>
        </div>
        <form method="get" className="flex gap-1">
          <select
            name="branchId"
            defaultValue={branchId ?? ''}
            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
          >
            <option value="">All branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
          <button type="submit" className="h-8 rounded-md border px-2 text-xs hover:bg-accent">Go</button>
        </form>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-md border border-dashed p-10 text-center">
          <p className="text-xs text-muted-foreground">No stock on hand.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {Array.from(byBranch.entries()).map(([bId, group]) => (
            <div key={bId} className="overflow-x-auto rounded-md border">
              <div className="flex justify-between border-b bg-muted/30 px-3 py-2">
                <span className="text-xs font-medium">{group.name}</span>
                <span className="text-xs font-semibold">{formatMoney(group.subtotal.toFixed(2))}</span>
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b bg-muted/10">
                    <th className="text-left px-3 py-2 font-medium">SKU / Item</th>
                    <th className="text-left px-3 py-2 font-medium hidden sm:table-cell">Category</th>
                    <th className="text-right px-3 py-2 font-medium">Qty</th>
                    <th className="text-right px-3 py-2 font-medium">Avg Cost</th>
                    <th className="text-right px-3 py-2 font-medium">Value</th>
                  </tr>
                </thead>
                <tbody>
                  {group.rows.map((r) => (
                    <tr key={`${r.itemId}:${r.branchId}`} className="border-b last:border-0 hover:bg-muted/10">
                      <td className="px-3 py-2">
                        <Link href={`/inventory/stock/${r.itemId}`} className="hover:underline">
                          <div className="font-medium max-w-[180px] truncate">{r.itemName}</div>
                          <div className="text-[10px] text-muted-foreground font-mono">{r.sku}</div>
                        </Link>
                      </td>
                      <td className="px-3 py-2 text-muted-foreground hidden sm:table-cell">{r.categoryName}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.totalQty.toFixed(0)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">
                        {formatMoney(r.avgCost.toFixed(2))}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums font-medium">
                        {formatMoney(r.totalValue.toFixed(2))}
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
