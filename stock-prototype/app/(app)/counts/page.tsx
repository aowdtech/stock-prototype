import Link from 'next/link'
import { Plus } from 'lucide-react'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { formatDate } from '@/lib/format'

export const metadata = { title: 'Stock Count — WIND CLINIC Stock' }

const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'text-gray-600 border-gray-200 bg-gray-50',
  IN_PROGRESS: 'text-blue-700 border-blue-200 bg-blue-50',
  PENDING_APPROVAL: 'text-amber-700 border-amber-200 bg-amber-50',
  COMPLETED: 'text-green-700 border-green-200 bg-green-50',
  CANCELLED: 'text-gray-400 border-gray-200 bg-gray-50',
}

interface Props {
  searchParams: Promise<{ page?: string; status?: string; branchId?: string }>
}

export default async function CountsPage({ searchParams }: Props) {
  const session = await getSession()
  const sp = await searchParams
  const page = Math.max(1, parseInt(sp.page ?? '1'))
  const pageSize = 25
  const status = sp.status ?? undefined
  const branchId =
    session.user.role === 'STOCK_OFFICER' ? session.user.branchId : sp.branchId ?? undefined

  const where = {
    ...(branchId ? { branchId } : {}),
    ...(status ? { status: status as never } : {}),
  }

  const [sessions, total, branches] = await Promise.all([
    db.countSession.findMany({
      where,
      include: {
        branch: { select: { id: true, name: true } },
        lines: { select: { id: true, needsRecount: true, countedQty: true } },
        approval: { select: { status: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.countSession.count({ where }),
    session.user.role === 'BRANCH_MANAGER'
      ? db.branch.findMany({ where: { isActive: true }, select: { id: true, name: true } })
      : Promise.resolve([]),
  ])

  const totalPages = Math.ceil(total / pageSize)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Stock Count</h1>
          <p className="text-sm text-gray-500 mt-0.5">{total} sessions</p>
        </div>
        <Link href="/counts/new">
          <Button>
            <Plus className="h-4 w-4 mr-2" />
            New Count
          </Button>
        </Link>
      </div>

      <form method="get" className="flex gap-2 flex-wrap">
        <select
          name="status"
          defaultValue={status ?? ''}
          className="h-9 rounded-md border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">All Statuses</option>
          <option value="IN_PROGRESS">In Progress</option>
          <option value="PENDING_APPROVAL">Pending Approval</option>
          <option value="COMPLETED">Completed</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
        {session.user.role === 'BRANCH_MANAGER' && branches.length > 0 && (
          <select
            name="branchId"
            defaultValue={branchId ?? ''}
            className="h-9 rounded-md border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">All Branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        )}
        <Button type="submit" variant="outline" size="sm" className="h-9">Filter</Button>
        {(status || branchId) && (
          <Link href="/counts">
            <Button variant="ghost" size="sm" className="h-9">Clear</Button>
          </Link>
        )}
      </form>

      {sessions.length === 0 ? (
        <div className="text-center py-12 text-gray-500">
          <p className="text-sm">No count sessions found.</p>
          <Link href="/counts/new" className="mt-2 inline-block">
            <Button size="sm" className="mt-2">
              <Plus className="h-4 w-4 mr-1" />
              Start first count
            </Button>
          </Link>
        </div>
      ) : (
        <div className="border border-gray-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Doc #</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Branch</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Type</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Lines</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Progress</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Started</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {sessions.map((s) => {
                const counted = s.lines.filter((l) => l.countedQty !== null).length
                const recount = s.lines.filter((l) => l.needsRecount).length
                return (
                  <tr key={s.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-blue-600">
                      {s.docNumber}
                    </td>
                    <td className="px-4 py-3 text-gray-900">{s.branch.name}</td>
                    <td className="px-4 py-3 text-gray-600">{s.type}</td>
                    <td className="px-4 py-3 text-gray-600">{s.lines.length}</td>
                    <td className="px-4 py-3 text-gray-600">
                      {counted}/{s.lines.length}
                      {recount > 0 && (
                        <span className="ml-1 text-xs text-amber-600">({recount} recount)</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gray-600">
                      {s.startedAt ? formatDate(s.startedAt) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="outline" className={STATUS_STYLES[s.status] ?? ''}>
                        {s.status === 'IN_PROGRESS' ? 'In Progress' :
                         s.status === 'PENDING_APPROVAL' ? 'Pending' : s.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/counts/${s.id}`}
                        className="text-blue-600 hover:underline text-sm"
                      >
                        {s.status === 'IN_PROGRESS' ? 'Count' : 'View'}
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
          <span className="text-sm text-gray-500 self-center">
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
