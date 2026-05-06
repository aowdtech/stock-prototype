import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { formatMoney, formatDate } from '@/lib/format'
import Link from 'next/link'

export const metadata: Metadata = { title: 'Slow-Moving Items — WIND CLINIC Stock' }

const SLOW_DAYS = 60 // no movement in 60 days = slow-moving

interface Props {
  searchParams: Promise<{ branchId?: string; days?: string }>
}

export default async function SlowMovingPage({ searchParams }: Props) {
  const session = await getSession()
  if (session.user.role !== 'BRANCH_MANAGER') redirect('/dashboard')

  const sp = await searchParams
  const branchId = sp.branchId ?? undefined
  const days = Math.max(14, parseInt(sp.days ?? String(SLOW_DAYS)))
  const cutoff = new Date(Date.now() - days * 86400000)

  const branches = await db.branch.findMany({ where: { isActive: true }, orderBy: { code: 'asc' } })

  // Get all items with stock on hand > 0
  const stockRows = await db.stockOnHand.findMany({
    where: {
      ...(branchId ? { branchId } : {}),
      qtyOnHand: { gt: 0 },
      item: { isActive: true, deletedAt: null },
    },
    include: {
      item: { include: { category: { select: { name: true } } } },
      branch: { select: { id: true, name: true } },
    },
  })

  // Find last movement per item+branch
  const keys = stockRows.map((s) => ({ itemId: s.itemId, branchId: s.branchId }))
  const lastMovements = await db.stockMovement.findMany({
    where: {
      OR: keys,
      type: { notIn: ['TRANSFER_OUT', 'TRANSFER_IN'] },
    },
    orderBy: { occurredAt: 'desc' },
    select: { itemId: true, branchId: true, occurredAt: true },
    distinct: ['itemId', 'branchId'],
  })

  const lastMoveMap = new Map<string, Date>()
  for (const m of lastMovements) {
    lastMoveMap.set(`${m.itemId}:${m.branchId}`, m.occurredAt)
  }

  type SlowItem = {
    itemId: string
    sku: string
    itemName: string
    categoryName: string
    branchId: string
    branchName: string
    qtyOnHand: Decimal
    avgCost: Decimal
    value: Decimal
    lastMovedAt: Date | null
    daysSinceMove: number | null
  }

  // Build slow-moving list
  const slowItems: SlowItem[] = []
  for (const s of stockRows) {
    const lastMove = lastMoveMap.get(`${s.itemId}:${s.branchId}`) ?? null
    if (lastMove && lastMove >= cutoff) continue
    const qty = new Decimal(s.qtyOnHand.toString())
    const cost = new Decimal(s.averageCost.toString())
    slowItems.push({
      itemId: s.itemId,
      sku: s.item.sku,
      itemName: s.item.name,
      categoryName: s.item.category.name,
      branchId: s.branchId,
      branchName: s.branch.name,
      qtyOnHand: qty,
      avgCost: cost,
      value: qty.times(cost),
      lastMovedAt: lastMove,
      daysSinceMove: lastMove
        ? Math.floor((Date.now() - lastMove.getTime()) / 86400000)
        : null,
    })
  }
  slowItems.sort((a, b) => (b.daysSinceMove ?? 9999) - (a.daysSinceMove ?? 9999))

  const totalValue = slowItems.reduce((s: Decimal, r: SlowItem) => s.plus(r.value), new Decimal(0))

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-medium">Slow-Moving Items</h1>
          <p className="text-xs text-muted-foreground">
            {slowItems.length} items with no movement in {days}+ days ·{' '}
            <span className="font-medium">{formatMoney(totalValue.toFixed(2))}</span> at risk
          </p>
        </div>
        <form method="get" className="flex gap-1 flex-wrap">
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
          <select
            name="days"
            defaultValue={String(days)}
            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
          >
            <option value="30">30 days</option>
            <option value="60">60 days</option>
            <option value="90">90 days</option>
            <option value="180">180 days</option>
          </select>
          <button type="submit" className="h-8 rounded-md border px-2 text-xs hover:bg-accent">Go</button>
        </form>
      </div>

      {slowItems.length === 0 ? (
        <div className="rounded-md border border-dashed p-10 text-center">
          <p className="text-xs text-muted-foreground">
            No slow-moving items — all items had movement in the last {days} days.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b bg-muted/30">
                <th className="text-left px-3 py-2 font-medium">SKU / Item</th>
                <th className="text-left px-3 py-2 font-medium hidden sm:table-cell">Category</th>
                <th className="text-left px-3 py-2 font-medium">Branch</th>
                <th className="text-right px-3 py-2 font-medium">Qty</th>
                <th className="text-right px-3 py-2 font-medium">Value</th>
                <th className="text-right px-3 py-2 font-medium">Last Move</th>
                <th className="text-right px-3 py-2 font-medium">Days Idle</th>
              </tr>
            </thead>
            <tbody>
              {slowItems.map((r) => (
                <tr key={`${r.itemId}:${r.branchId}`} className="border-b last:border-0 hover:bg-muted/10">
                  <td className="px-3 py-2">
                    <Link href={`/inventory/stock/${r.itemId}`} className="hover:underline">
                      <div className="font-medium max-w-[160px] truncate">{r.itemName}</div>
                      <div className="text-[10px] text-muted-foreground font-mono">{r.sku}</div>
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-muted-foreground hidden sm:table-cell">{r.categoryName}</td>
                  <td className="px-3 py-2 text-muted-foreground">{r.branchName}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.qtyOnHand.toFixed(0)}</td>
                  <td className="px-3 py-2 text-right tabular-nums font-medium">
                    {formatMoney(r.value.toFixed(2))}
                  </td>
                  <td className="px-3 py-2 text-right text-muted-foreground">
                    {r.lastMovedAt ? formatDate(r.lastMovedAt) : 'Never'}
                  </td>
                  <td className={`px-3 py-2 text-right tabular-nums font-semibold ${(r.daysSinceMove ?? 9999) > 90 ? 'text-red-700' : 'text-amber-700'}`}>
                    {r.daysSinceMove ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
