import type { Metadata } from 'next'
import Link from 'next/link'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { branchScope } from '@/lib/scope'
import { formatDate } from '@/lib/format'
import { daysToExpiry, lotSeverity } from '@/lib/stock'
import { EmptyState } from '@/components/ui/empty-state'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Info } from 'lucide-react'

export const metadata: Metadata = { title: 'Lots & Expiry' }

const SEVERITY_CLASSES: Record<string, string> = {
  expired: 'bg-red-50 text-red-700 border-red-200',
  critical: 'bg-orange-50 text-orange-700 border-orange-200',
  warning: 'bg-amber-50 text-amber-700 border-amber-200',
  healthy: 'bg-green-50 text-green-700 border-green-200',
}

const ROW_CLASSES: Record<string, string> = {
  expired: 'bg-red-50/40',
  critical: 'bg-amber-50/30',
  warning: '',
  healthy: '',
}

export default async function LotsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const params = await searchParams
  const session = await getSession()
  const branchId = branchScope(session, params.branchId)
  const q = params.q
  const severityFilter = params.severity
  const page = Math.max(1, parseInt(params.page ?? '1'))
  const pageSize = 50

  const lots = await db.lot.findMany({
    where: {
      status: { notIn: ['DEPLETED'] },
      stockOnHand: branchId
        ? { some: { branchId, qtyOnHand: { gt: 0 } } }
        : { some: { qtyOnHand: { gt: 0 } } },
      ...(q
        ? {
            OR: [
              { lotNumber: { contains: q } },
              { item: { name: { contains: q } } },
              { item: { sku: { contains: q } } },
            ],
          }
        : {}),
    },
    include: {
      item: { include: { category: true } },
      stockOnHand: {
        where: branchId ? { branchId, qtyOnHand: { gt: 0 } } : { qtyOnHand: { gt: 0 } },
        include: { branch: true, zone: true },
      },
    },
    orderBy: { expiryDate: 'asc' },
  })

  const withSeverity = lots.map((lot) => {
    const days = daysToExpiry(lot.expiryDate)
    const sev = lotSeverity(days)
    const totalQty = lot.stockOnHand.reduce(
      (sum, s) => sum + parseFloat(s.qtyOnHand.toString()),
      0,
    )
    return { ...lot, days, sev, totalQty }
  })

  const counts = {
    expired: withSeverity.filter((l) => l.sev === 'expired').length,
    critical: withSeverity.filter((l) => l.sev === 'critical').length,
    warning: withSeverity.filter((l) => l.sev === 'warning').length,
    healthy: withSeverity.filter((l) => l.sev === 'healthy').length,
  }

  const filtered = severityFilter ? withSeverity.filter((l) => l.sev === severityFilter) : withSeverity
  const total = filtered.length
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize)
  const totalPages = Math.ceil(total / pageSize)

  const isManager = session.user.role === 'BRANCH_MANAGER'
  const branches = isManager
    ? await db.branch.findMany({ where: { isActive: true }, orderBy: { code: 'asc' } })
    : []

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-medium">Lots & Expiry</h1>
      </div>

      {/* Stat row */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { key: 'expired', label: 'Expired', count: counts.expired, color: 'text-red-700' },
          { key: 'critical', label: '≤7 days', count: counts.critical, color: 'text-orange-600' },
          { key: 'warning', label: '≤30 days', count: counts.warning, color: 'text-amber-600' },
          { key: 'healthy', label: 'Healthy', count: counts.healthy, color: 'text-green-700' },
        ].map((s) => (
          <Link
            key={s.key}
            href={`/inventory/lots?${new URLSearchParams({ ...params, severity: s.key }).toString()}`}
            className={cn(
              'rounded-md border px-3 py-2 text-center hover:bg-accent/40 transition-colors',
              severityFilter === s.key && 'ring-1 ring-primary',
            )}
          >
            <div className={cn('text-xl font-semibold', s.color)}>{s.count}</div>
            <div className="text-[11px] text-muted-foreground">{s.label}</div>
          </Link>
        ))}
      </div>

      {/* Filter bar */}
      <form method="get" className="flex flex-wrap items-center gap-2">
        <input
          name="q"
          placeholder="Search lot, item…"
          defaultValue={q ?? ''}
          className="h-8 rounded-md border border-input bg-background px-3 text-xs w-44"
        />
        {isManager && (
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
        )}
        <Button type="submit" size="sm" variant="secondary" className="h-8 text-xs">
          Filter
        </Button>
        {(q || severityFilter || branchId) && (
          <Link href="/inventory/lots" className="text-xs text-muted-foreground hover:text-foreground">
            Clear
          </Link>
        )}
      </form>

      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b bg-muted/30">
              <th className="text-left px-3 py-2 font-medium">Lot</th>
              <th className="text-left px-3 py-2 font-medium">Item</th>
              <th className="text-right px-3 py-2 font-medium">Qty</th>
              <th className="text-right px-3 py-2 font-medium hidden md:table-cell">Mfg Date</th>
              <th className="text-right px-3 py-2 font-medium">Exp Date</th>
              <th className="text-right px-3 py-2 font-medium">Days Left</th>
              <th className="text-left px-3 py-2 font-medium hidden lg:table-cell">Location</th>
              <th className="text-left px-3 py-2 font-medium">Severity</th>
              <th className="text-left px-3 py-2 font-medium hidden xl:table-cell">Action</th>
            </tr>
          </thead>
          <tbody>
            {paged.length === 0 && (
              <tr>
                <td colSpan={9}>
                  <EmptyState
                    title="No lots match"
                    description="Try adjusting your search or severity filter."
                  />
                </td>
              </tr>
            )}
            {paged.map((lot) => (
              <tr
                key={lot.id}
                className={cn('border-b last:border-0', ROW_CLASSES[lot.sev])}
              >
                <td className="px-3 py-2 font-mono text-[11px]">{lot.lotNumber}</td>
                <td className="px-3 py-2">
                  <div className="font-medium max-w-[160px] truncate">{lot.item.name}</div>
                  <div className="text-[10px] text-muted-foreground">{lot.item.sku}</div>
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{lot.totalQty.toFixed(0)}</td>
                <td className="px-3 py-2 text-right text-muted-foreground hidden md:table-cell">
                  {lot.manufactureDate ? formatDate(lot.manufactureDate) : '—'}
                </td>
                <td className="px-3 py-2 text-right">{formatDate(lot.expiryDate)}</td>
                <td
                  className={cn(
                    'px-3 py-2 text-right tabular-nums font-medium',
                    lot.days < 0
                      ? 'text-red-700'
                      : lot.days <= 7
                        ? 'text-orange-600'
                        : lot.days <= 30
                          ? 'text-amber-600'
                          : 'text-muted-foreground',
                  )}
                >
                  {lot.days < 0 ? (
                    <span className="rounded bg-red-100 px-1 text-red-700">EXPIRED</span>
                  ) : (
                    `${lot.days}d`
                  )}
                </td>
                <td className="px-3 py-2 text-muted-foreground hidden lg:table-cell">
                  {lot.stockOnHand
                    .map((s) => `${s.branch.name}${s.zone ? ` / ${s.zone.code}` : ''}`)
                    .join(', ')}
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
                <td className="px-3 py-2 hidden xl:table-cell">
                  {lot.sev === 'expired' ? (
                    <Button size="sm" variant="outline" className="h-6 text-[11px] text-red-700" disabled>
                      Write-off
                    </Button>
                  ) : lot.sev === 'critical' || lot.sev === 'warning' ? (
                    <Button size="sm" variant="outline" className="h-6 text-[11px]" disabled>
                      Issue / Transfer
                    </Button>
                  ) : (
                    <Link
                      href={`/inventory/stock/${lot.itemId}`}
                      className="text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      Details
                    </Link>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Info bar */}
      <div className="flex items-start gap-2 rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
        <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
        <span>
          Stock issues and transfers auto-pick the earliest-expiring lot (FEFO). You can override with a written reason.
        </span>
      </div>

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
