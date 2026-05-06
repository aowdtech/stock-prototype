import type { Metadata } from 'next'
import Link from 'next/link'
import { Plus } from 'lucide-react'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { formatDate } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { redirect } from 'next/navigation'

export const metadata: Metadata = { title: 'Recall Management — WIND CLINIC Stock' }

const STATUS_STYLES: Record<string, string> = {
  INVESTIGATING: 'text-amber-700 border-amber-200 bg-amber-50',
  ACTIVE: 'text-red-700 border-red-200 bg-red-50',
  RESOLVED: 'text-green-700 border-green-200 bg-green-50',
  CANCELLED: 'text-gray-400 border-gray-200 bg-gray-50',
}

interface Props {
  searchParams: Promise<{ status?: string; page?: string }>
}

export default async function RecallPage({ searchParams }: Props) {
  const session = await getSession()
  if (session.user.role !== 'BRANCH_MANAGER') redirect('/dashboard')

  const sp = await searchParams
  const status = sp.status ?? undefined
  const page = Math.max(1, parseInt(sp.page ?? '1'))
  const pageSize = 25

  const where = {
    ...(status ? { status: status as never } : {}),
  }

  const [recalls, total] = await Promise.all([
    db.recall.findMany({
      where,
      include: {
        traces: { select: { branchId: true } },
      },
      orderBy: { initiatedAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.recall.count({ where }),
  ])

  const itemIds = [...new Set(recalls.map((r) => r.affectedItemId))]
  const items = await db.item.findMany({
    where: { id: { in: itemIds } },
    select: { id: true, sku: true, name: true },
  })
  const itemMap = new Map(items.map((i) => [i.id, i]))

  const totalPages = Math.ceil(total / pageSize)

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-medium">Recall Management</h1>
          <p className="text-xs text-muted-foreground">{total} recall{total !== 1 ? 's' : ''}</p>
        </div>
        <Link href="/recall/new">
          <Button size="sm" className="h-8 text-xs gap-1.5">
            <Plus className="h-3.5 w-3.5" />
            New Recall
          </Button>
        </Link>
      </div>

      <form method="get" className="flex gap-2">
        <select
          name="status"
          defaultValue={status ?? ''}
          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
        >
          <option value="">All Statuses</option>
          <option value="INVESTIGATING">Investigating</option>
          <option value="ACTIVE">Active</option>
          <option value="RESOLVED">Resolved</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
        <button type="submit" className="h-8 rounded-md border px-2 text-xs hover:bg-accent">
          Filter
        </button>
        {status && (
          <Link href="/recall">
            <Button variant="ghost" size="sm" className="h-8 text-xs">Clear</Button>
          </Link>
        )}
      </form>

      {recalls.length === 0 ? (
        <EmptyState
          title="No recalls found"
          description="No active recall events. Initiate one when a lot quality issue is identified."
          action={
            <Link href="/recall/new">
              <Button size="sm"><Plus className="h-4 w-4 mr-1" />Initiate Recall</Button>
            </Link>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b bg-muted/30">
                <th className="text-left px-3 py-2 font-medium">Doc #</th>
                <th className="text-left px-3 py-2 font-medium">Item</th>
                <th className="text-left px-3 py-2 font-medium hidden sm:table-cell">Lot(s)</th>
                <th className="text-left px-3 py-2 font-medium hidden md:table-cell">Source</th>
                <th className="text-left px-3 py-2 font-medium">Initiated</th>
                <th className="text-left px-3 py-2 font-medium hidden lg:table-cell">Branches</th>
                <th className="text-left px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {recalls.map((r) => {
                const item = itemMap.get(r.affectedItemId)
                const branchCount = new Set(r.traces.map((t) => t.branchId)).size
                return (
                  <tr key={r.id} className="border-b last:border-0 hover:bg-muted/10">
                    <td className="px-3 py-2 font-mono text-[11px] font-medium text-blue-600">
                      {r.docNumber}
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-medium max-w-[140px] truncate">{item?.name ?? '-'}</div>
                      <div className="text-[10px] text-muted-foreground font-mono">{item?.sku}</div>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground hidden sm:table-cell max-w-[120px] truncate">
                      {r.affectedLotNumbers}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground hidden md:table-cell">
                      {r.source}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {formatDate(r.initiatedAt)}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground hidden lg:table-cell">
                      {branchCount}
                    </td>
                    <td className="px-3 py-2">
                      <Badge variant="outline" className={STATUS_STYLES[r.status] ?? ''}>
                        {r.status}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Link
                        href={`/recall/${r.id}`}
                        className="text-blue-600 hover:underline"
                      >
                        View
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex justify-center gap-2">
          {page > 1 && (
            <Link href={`?page=${page - 1}${status ? `&status=${status}` : ''}`}>
              <Button variant="outline" size="sm">Previous</Button>
            </Link>
          )}
          <span className="text-sm text-muted-foreground self-center">
            Page {page} of {totalPages}
          </span>
          {page < totalPages && (
            <Link href={`?page=${page + 1}${status ? `&status=${status}` : ''}`}>
              <Button variant="outline" size="sm">Next</Button>
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
