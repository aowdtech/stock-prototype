import type { Metadata } from 'next'
import Link from 'next/link'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { formatMoney } from '@/lib/format'
import { EmptyState } from '@/components/ui/empty-state'
import { Button } from '@/components/ui/button'
import { Plus, Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Item Master' }

const TRACKING_LABELS: Record<string, string> = {
  NONE: '—',
  LOT_AND_EXPIRY: 'Lot+Exp',
  SERIAL: 'Serial',
}

export default async function ItemsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const params = await searchParams
  const session = await getSession()
  const canViewCost = session.user.role === 'BRANCH_MANAGER'

  const q = params.q
  const categoryId = params.categoryId
  const isActive = params.isActive !== 'false'
  const page = Math.max(1, parseInt(params.page ?? '1'))
  const pageSize = 50

  const [categories, items, total] = await Promise.all([
    db.itemCategory.findMany({ orderBy: { name: 'asc' } }),
    db.item.findMany({
      where: {
        isActive,
        deletedAt: null,
        ...(categoryId ? { categoryId } : {}),
        ...(q
          ? { OR: [{ name: { contains: q } }, { sku: { contains: q } }, { brand: { contains: q } }] }
          : {}),
      },
      include: { category: true },
      orderBy: { sku: 'asc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.item.count({
      where: {
        isActive,
        deletedAt: null,
        ...(categoryId ? { categoryId } : {}),
        ...(q
          ? { OR: [{ name: { contains: q } }, { sku: { contains: q } }, { brand: { contains: q } }] }
          : {}),
      },
    }),
  ])

  const totalPages = Math.ceil(total / pageSize)

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-medium">Item Master</h1>
          <p className="text-xs text-muted-foreground">{total} items</p>
        </div>
        <Button size="sm" className="h-7 text-xs gap-1" disabled>
          <Plus className="h-3 w-3" /> New Item
        </Button>
      </div>

      {/* Filter bar — simple form GET for zero JS */}
      <form method="get" className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="absolute left-2 top-2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <Input
            name="q"
            placeholder="Search SKU, name…"
            defaultValue={q ?? ''}
            className="h-8 pl-7 text-xs w-48"
          />
        </div>
        <select
          name="categoryId"
          defaultValue={categoryId ?? ''}
          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          name="isActive"
          defaultValue={isActive ? 'true' : 'false'}
          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
        >
          <option value="true">Active</option>
          <option value="false">Inactive</option>
        </select>
        <Button type="submit" size="sm" variant="secondary" className="h-8 text-xs">
          Filter
        </Button>
        {(q || categoryId) && (
          <Link href="/inventory/items" className="text-xs text-muted-foreground hover:text-foreground">
            Clear
          </Link>
        )}
      </form>

      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b bg-muted/30">
              <th className="text-left px-3 py-2 font-medium">SKU</th>
              <th className="text-left px-3 py-2 font-medium">Name</th>
              <th className="text-left px-3 py-2 font-medium hidden lg:table-cell">Category</th>
              <th className="text-left px-3 py-2 font-medium hidden md:table-cell">UOM</th>
              <th className="text-left px-3 py-2 font-medium hidden xl:table-cell">Tracking</th>
              <th className="text-center px-3 py-2 font-medium hidden xl:table-cell">Cold</th>
              <th className="text-center px-3 py-2 font-medium hidden xl:table-cell">Ctrl</th>
              {canViewCost && (
                <th className="text-right px-3 py-2 font-medium">Last Cost</th>
              )}
              <th className="text-center px-3 py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td colSpan={9}>
                  <EmptyState
                    title="No items found"
                    description="Try adjusting your search or filter."
                  />
                </td>
              </tr>
            )}
            {items.map((item) => (
              <tr
                key={item.id}
                className={cn(
                  'border-b last:border-0 hover:bg-accent/30',
                  !item.isActive && 'opacity-50',
                )}
              >
                <td className="px-3 py-2 font-mono text-[11px]">
                  <Link href={`/inventory/stock/${item.id}`} className="hover:underline text-muted-foreground">
                    {item.sku}
                  </Link>
                </td>
                <td className="px-3 py-2">
                  <div className="font-medium max-w-[200px] truncate">{item.name}</div>
                  {item.brand && (
                    <div className="text-[10px] text-muted-foreground">{item.brand}</div>
                  )}
                </td>
                <td className="px-3 py-2 text-muted-foreground hidden lg:table-cell">
                  {item.category.name}
                </td>
                <td className="px-3 py-2 text-muted-foreground hidden md:table-cell">
                  {item.baseUom.toLowerCase()}
                </td>
                <td className="px-3 py-2 text-muted-foreground hidden xl:table-cell">
                  {TRACKING_LABELS[item.trackingMode]}
                </td>
                <td className="px-3 py-2 text-center hidden xl:table-cell">
                  {item.isColdChain ? '❄️' : '—'}
                </td>
                <td className="px-3 py-2 text-center hidden xl:table-cell">
                  {item.isControlled ? '⚠' : '—'}
                </td>
                {canViewCost && (
                  <td className="px-3 py-2 text-right tabular-nums">
                    {formatMoney(item.lastCost.toString())}
                  </td>
                )}
                <td className="px-3 py-2 text-center">
                  <span
                    className={cn(
                      'inline-flex rounded border px-1.5 py-0.5 text-[10px] font-medium',
                      item.isActive
                        ? 'bg-green-50 text-green-700 border-green-200'
                        : 'bg-slate-50 text-slate-500 border-slate-200',
                    )}
                  >
                    {item.isActive ? 'Active' : 'Inactive'}
                  </span>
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
