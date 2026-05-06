import type { Metadata } from 'next'
import Link from 'next/link'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { branchScope } from '@/lib/scope'
import { formatMoney, formatDateTime } from '@/lib/format'
import { MovementTypeBadge } from '@/components/stock/movement-type-badge'
import { EmptyState } from '@/components/ui/empty-state'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'All Movements' }

const MOVEMENT_TYPES = [
  'RECEIPT',
  'ISSUE',
  'TRANSFER_OUT',
  'TRANSFER_IN',
  'ADJUSTMENT_IN',
  'ADJUSTMENT_OUT',
  'COUNT_ADJUSTMENT',
  'RECALL_HOLD',
] as const

export default async function MovementsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const params = await searchParams
  const session = await getSession()
  const isManager = session.user.role === 'BRANCH_MANAGER'
  const branchId = branchScope(session, params.branchId)
  const canViewCost = isManager

  const q = params.q
  const typeFilter = params.type
  const itemId = params.itemId
  const from = params.from ? new Date(params.from) : undefined
  const to = params.to ? new Date(params.to) : undefined
  const page = Math.max(1, parseInt(params.page ?? '1'))
  const pageSize = 50

  const branches = isManager
    ? await db.branch.findMany({ where: { isActive: true }, orderBy: { code: 'asc' } })
    : []

  const where = {
    ...(branchId ? { branchId } : {}),
    ...(itemId ? { itemId } : {}),
    ...(typeFilter ? { type: { equals: typeFilter as never } } : {}),
    ...(from || to
      ? { occurredAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } }
      : {}),
    ...(q
      ? { item: { OR: [{ name: { contains: q } }, { sku: { contains: q } }] } }
      : {}),
  }

  const [movements, total] = await Promise.all([
    db.stockMovement.findMany({
      where,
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
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.stockMovement.count({ where }),
  ])

  const totalPages = Math.ceil(total / pageSize)

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-medium">All Movements</h1>
          <p className="text-xs text-muted-foreground">{total} records</p>
        </div>
      </div>

      {/* Filter bar */}
      <form method="get" className="flex flex-wrap items-center gap-2">
        <input
          name="q"
          placeholder="Search item…"
          defaultValue={q ?? ''}
          className="h-8 rounded-md border border-input bg-background px-3 text-xs w-40"
        />
        <select
          name="type"
          defaultValue={typeFilter ?? ''}
          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
        >
          <option value="">All types</option>
          {MOVEMENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {t.replace(/_/g, ' ')}
            </option>
          ))}
        </select>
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
        <input
          type="date"
          name="from"
          defaultValue={params.from ?? ''}
          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
        />
        <span className="text-xs text-muted-foreground">–</span>
        <input
          type="date"
          name="to"
          defaultValue={params.to ?? ''}
          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
        />
        <Button type="submit" size="sm" variant="secondary" className="h-8 text-xs">
          Filter
        </Button>
        {(q || typeFilter || branchId || params.from || params.to) && (
          <Link href="/movements" className="text-xs text-muted-foreground hover:text-foreground">
            Clear
          </Link>
        )}
      </form>

      <div className="rounded-md border overflow-x-auto">
        <table className="w-full text-xs min-w-[640px]">
          <thead>
            <tr className="border-b bg-muted/30">
              <th className="text-left px-3 py-2 font-medium">Date / Time</th>
              <th className="text-left px-3 py-2 font-medium">Type</th>
              <th className="text-left px-3 py-2 font-medium">Item</th>
              {isManager && <th className="text-left px-3 py-2 font-medium">Branch</th>}
              <th className="text-left px-3 py-2 font-medium hidden md:table-cell">Doc</th>
              <th className="text-right px-3 py-2 font-medium">Qty</th>
              {canViewCost && (
                <th className="text-right px-3 py-2 font-medium hidden lg:table-cell">Total</th>
              )}
              <th className="text-left px-3 py-2 font-medium hidden sm:table-cell">By</th>
            </tr>
          </thead>
          <tbody>
            {movements.length === 0 && (
              <tr>
                <td colSpan={8}>
                  <EmptyState
                    title="No movements match"
                    description="Try adjusting the filters or date range."
                  />
                </td>
              </tr>
            )}
            {movements.map((m) => {
              const isPositive = m.qtyDelta.gt(0)
              const docNumber =
                m.goodsReceipt?.docNumber ??
                m.stockIssue?.docNumber ??
                m.transfer?.docNumber ??
                m.adjustment?.docNumber ??
                null
              return (
                <tr key={m.id.toString()} className="border-b last:border-0 hover:bg-accent/20">
                  <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">
                    {formatDateTime(m.occurredAt)}
                  </td>
                  <td className="px-3 py-2">
                    <MovementTypeBadge type={m.type} />
                  </td>
                  <td className="px-3 py-2">
                    <div className="max-w-[160px] truncate font-medium">{m.item.name}</div>
                    {m.lot && (
                      <div className="text-[10px] text-muted-foreground font-mono">
                        {m.lot.lotNumber}
                      </div>
                    )}
                  </td>
                  {isManager && (
                    <td className="px-3 py-2 text-muted-foreground">{m.branch.name}</td>
                  )}
                  <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground hidden md:table-cell">
                    {docNumber ?? '—'}
                  </td>
                  <td
                    className={cn(
                      'px-3 py-2 text-right tabular-nums font-mono',
                      isPositive ? 'text-green-700' : 'text-red-700',
                    )}
                  >
                    {isPositive ? '+' : ''}
                    {parseFloat(m.qtyDelta.toString()).toFixed(0)}
                  </td>
                  {canViewCost && (
                    <td className="px-3 py-2 text-right tabular-nums text-muted-foreground hidden lg:table-cell">
                      {formatMoney(m.totalCost.toString())}
                    </td>
                  )}
                  <td className="px-3 py-2 text-muted-foreground hidden sm:table-cell truncate max-w-[80px]">
                    {m.createdBy.fullName.split(' ')[0]}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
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
