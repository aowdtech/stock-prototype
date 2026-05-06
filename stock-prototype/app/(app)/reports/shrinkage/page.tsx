import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { formatMoney, formatDate } from '@/lib/format'

export const metadata: Metadata = { title: 'Shrinkage Report — WIND CLINIC Stock' }

const CURRENT_YEAR = new Date().getFullYear()

interface Props {
  searchParams: Promise<{ period?: string; branchId?: string }>
}

export default async function ShrinkagePage({ searchParams }: Props) {
  const session = await getSession()
  if (session.user.role !== 'BRANCH_MANAGER') redirect('/dashboard')

  const sp = await searchParams
  const now = new Date()
  const defaultPeriod = `${now.getFullYear()}-${(now.getMonth() + 1).toString().padStart(2, '0')}`
  const period = sp.period ?? defaultPeriod
  const branchId = sp.branchId ?? undefined

  const [year, month] = period.split('-').map(Number)
  const fromDate = new Date(year, month - 1, 1)
  const toDate = new Date(year, month, 0, 23, 59, 59, 999)

  const branches = await db.branch.findMany({ where: { isActive: true }, orderBy: { code: 'asc' } })

  // Shrinkage = ADJUSTMENT_OUT movements with DAMAGE, EXPIRED_WRITE_OFF, THEFT_LOSS reasons
  // + ISSUE movements with reason DAMAGED or EXPIRED
  const shrinkageMovements = await db.stockMovement.findMany({
    where: {
      status: 'POSTED',
      occurredAt: { gte: fromDate, lte: toDate },
      ...(branchId ? { branchId } : {}),
      OR: [
        {
          type: 'ADJUSTMENT_OUT',
          adjustment: {
            reason: { in: ['DAMAGE', 'EXPIRED_WRITE_OFF', 'THEFT_LOSS'] },
          },
        },
        {
          type: 'ISSUE',
          stockIssue: {
            reason: { in: ['DAMAGED', 'EXPIRED'] },
          },
        },
      ],
    },
    include: {
      item: { select: { name: true, sku: true } },
      branch: { select: { name: true } },
      lot: { select: { lotNumber: true } },
      adjustment: { select: { docNumber: true, reason: true } },
      stockIssue: { select: { docNumber: true, reason: true } },
    },
    orderBy: { occurredAt: 'desc' },
  })

  type ShrinkRow = {
    date: Date
    docNumber: string
    category: string
    branchName: string
    itemName: string
    sku: string
    lotNumber: string | null
    qty: Decimal
    value: Decimal
  }

  const rows: ShrinkRow[] = shrinkageMovements.map((m) => {
    const qty = new Decimal(m.qtyDelta.toString()).abs()
    const value = new Decimal(m.totalCost.toString()).abs()
    const adj = m.adjustment
    const issue = m.stockIssue

    let category = 'Other'
    if (adj?.reason === 'DAMAGE' || issue?.reason === 'DAMAGED') category = 'Damage'
    else if (adj?.reason === 'EXPIRED_WRITE_OFF' || issue?.reason === 'EXPIRED') category = 'Expired'
    else if (adj?.reason === 'THEFT_LOSS') category = 'Theft/Loss'

    return {
      date: m.occurredAt,
      docNumber: adj?.docNumber ?? issue?.docNumber ?? '-',
      category,
      branchName: m.branch.name,
      itemName: m.item.name,
      sku: m.item.sku,
      lotNumber: m.lot?.lotNumber ?? null,
      qty,
      value,
    }
  })

  const totalShrinkage = rows.reduce((s, r) => s.plus(r.value), new Decimal(0))

  // Group by category for summary
  const byCategory = new Map<string, Decimal>()
  for (const r of rows) {
    byCategory.set(r.category, (byCategory.get(r.category) ?? new Decimal(0)).plus(r.value))
  }

  const periodOptions: { value: string; label: string }[] = []
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  for (let m = 12; m >= 1; m--) {
    const mm = m.toString().padStart(2, '0')
    periodOptions.push({ value: `${CURRENT_YEAR}-${mm}`, label: `${MONTHS[m - 1]} ${CURRENT_YEAR}` })
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-medium">Shrinkage Report</h1>
          <p className="text-xs text-muted-foreground">
            Write-offs: damage, expired, theft/loss ·{' '}
            <span className="font-medium text-red-700">{formatMoney(totalShrinkage.toFixed(2))}</span>
          </p>
        </div>
        <form method="get" className="flex gap-1 flex-wrap">
          <select
            name="period"
            defaultValue={period}
            className="h-8 rounded-md border border-input bg-background px-2 text-xs"
          >
            {periodOptions.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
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

      {/* Category summary */}
      {byCategory.size > 0 && (
        <div className="flex gap-3 flex-wrap">
          {Array.from(byCategory.entries()).map(([cat, val]) => (
            <div key={cat} className="rounded-md border px-3 py-2 min-w-[120px]">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wide">{cat}</p>
              <p className="text-sm font-semibold text-red-700 mt-0.5">
                {formatMoney(val.toFixed(2))}
              </p>
            </div>
          ))}
        </div>
      )}

      {rows.length === 0 ? (
        <div className="rounded-md border border-dashed p-10 text-center">
          <p className="text-xs text-muted-foreground">No shrinkage recorded in this period.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b bg-muted/30">
                <th className="text-left px-3 py-2 font-medium">Date</th>
                <th className="text-left px-3 py-2 font-medium">Doc</th>
                <th className="text-left px-3 py-2 font-medium">Category</th>
                <th className="text-left px-3 py-2 font-medium hidden md:table-cell">Branch</th>
                <th className="text-left px-3 py-2 font-medium">Item</th>
                <th className="text-left px-3 py-2 font-medium hidden sm:table-cell">Lot</th>
                <th className="text-right px-3 py-2 font-medium">Qty</th>
                <th className="text-right px-3 py-2 font-medium">Value</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-b last:border-0 hover:bg-muted/10">
                  <td className="px-3 py-2 text-muted-foreground">{formatDate(r.date)}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-blue-600">{r.docNumber}</td>
                  <td className="px-3 py-2">
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      r.category === 'Damage' ? 'bg-orange-50 text-orange-700' :
                      r.category === 'Expired' ? 'bg-red-50 text-red-700' :
                      'bg-amber-50 text-amber-700'
                    }`}>
                      {r.category}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-muted-foreground hidden md:table-cell">{r.branchName}</td>
                  <td className="px-3 py-2">
                    <div className="font-medium max-w-[140px] truncate">{r.itemName}</div>
                    <div className="text-[10px] text-muted-foreground font-mono">{r.sku}</div>
                  </td>
                  <td className="px-3 py-2 font-mono text-muted-foreground hidden sm:table-cell">
                    {r.lotNumber ?? '-'}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.qty.toFixed(0)}</td>
                  <td className="px-3 py-2 text-right tabular-nums font-medium text-red-700">
                    {formatMoney(r.value.toFixed(2))}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t bg-muted/20 font-medium">
                <td colSpan={7} className="px-3 py-2 text-xs">Total Shrinkage</td>
                <td className="px-3 py-2 text-right tabular-nums text-xs text-red-700">
                  {formatMoney(totalShrinkage.toFixed(2))}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  )
}
