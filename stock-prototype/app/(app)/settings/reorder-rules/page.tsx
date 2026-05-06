import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { formatQty } from '@/lib/format'
import { EmptyState } from '@/components/ui/empty-state'

export const metadata: Metadata = { title: 'Reorder Rules' }

export default async function ReorderRulesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const params = await searchParams
  const session = await getSession()
  if (session.user.role !== 'BRANCH_MANAGER') redirect('/dashboard')

  const branchId = params.branchId
  const page = Math.max(1, parseInt(params.page ?? '1'))
  const pageSize = 50

  const branches = await db.branch.findMany({ where: { isActive: true }, orderBy: { code: 'asc' } })

  const [rules, total] = await Promise.all([
    db.reorderRule.findMany({
      where: {
        isActive: true,
        ...(branchId ? { branchId } : {}),
      },
      include: {
        item: { include: { category: true } },
        branch: true,
      },
      orderBy: [{ branch: { code: 'asc' } }, { item: { sku: 'asc' } }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.reorderRule.count({
      where: {
        isActive: true,
        ...(branchId ? { branchId } : {}),
      },
    }),
  ])

  const totalPages = Math.ceil(total / pageSize)

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-medium">Reorder Rules</h1>
          <p className="text-xs text-muted-foreground">{total} rules (read-only)</p>
        </div>
      </div>

      {/* Filter */}
      <form method="get" className="flex items-center gap-2">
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
        <button
          type="submit"
          className="h-8 rounded-md border bg-secondary px-3 text-xs hover:bg-secondary/80"
        >
          Filter
        </button>
        {branchId && (
          <Link href="/settings/reorder-rules" className="text-xs text-muted-foreground hover:text-foreground">
            Clear
          </Link>
        )}
      </form>

      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b bg-muted/30">
              <th className="text-left px-3 py-2 font-medium">Branch</th>
              <th className="text-left px-3 py-2 font-medium">SKU</th>
              <th className="text-left px-3 py-2 font-medium">Item</th>
              <th className="text-left px-3 py-2 font-medium hidden lg:table-cell">Category</th>
              <th className="text-left px-3 py-2 font-medium hidden md:table-cell">Strategy</th>
              <th className="text-right px-3 py-2 font-medium">Min</th>
              <th className="text-right px-3 py-2 font-medium">ROP</th>
              <th className="text-right px-3 py-2 font-medium">Max</th>
              <th className="text-right px-3 py-2 font-medium">Safety</th>
              <th className="text-right px-3 py-2 font-medium hidden lg:table-cell">Lead</th>
            </tr>
          </thead>
          <tbody>
            {rules.length === 0 && (
              <tr>
                <td colSpan={10}>
                  <EmptyState title="No reorder rules" description="No rules configured yet." />
                </td>
              </tr>
            )}
            {rules.map((r) => (
              <tr key={r.id} className="border-b last:border-0 hover:bg-accent/20">
                <td className="px-3 py-2 font-medium">{r.branch.name}</td>
                <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground">{r.item.sku}</td>
                <td className="px-3 py-2 max-w-[160px] truncate">{r.item.name}</td>
                <td className="px-3 py-2 text-muted-foreground hidden lg:table-cell">
                  {r.item.category.name}
                </td>
                <td className="px-3 py-2 text-muted-foreground hidden md:table-cell capitalize">
                  {r.strategy.toLowerCase().replace('_', '-')}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{formatQty(r.minLevel)}</td>
                <td className="px-3 py-2 text-right tabular-nums font-semibold">
                  {formatQty(r.reorderPoint)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{formatQty(r.maxLevel)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">
                  {formatQty(r.safetyStock)}
                </td>
                <td className="px-3 py-2 text-right text-muted-foreground hidden lg:table-cell">
                  {r.leadTimeDays}d
                </td>
              </tr>
            ))}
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
