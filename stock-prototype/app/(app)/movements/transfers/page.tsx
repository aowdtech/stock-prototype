import Link from 'next/link'
import { Plus } from 'lucide-react'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { formatDate } from '@/lib/format'

export const metadata = { title: 'Transfers — WIND CLINIC Stock' }

const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'text-gray-600 border-gray-200 bg-gray-50',
  IN_TRANSIT: 'text-blue-700 border-blue-200 bg-blue-50',
  COMPLETED: 'text-green-700 border-green-200 bg-green-50',
  DISCREPANCY: 'text-red-700 border-red-200 bg-red-50',
  CANCELLED: 'text-gray-400 border-gray-200 bg-gray-50',
}

interface Props {
  searchParams: Promise<{ page?: string; q?: string; status?: string; branchId?: string }>
}

export default async function TransfersPage({ searchParams }: Props) {
  const session = await getSession()
  const sp = await searchParams
  const page = Math.max(1, parseInt(sp.page ?? '1'))
  const pageSize = 25
  const q = sp.q ?? undefined
  const status = sp.status ?? undefined
  const branchId =
    session.user.role === 'STOCK_OFFICER' ? session.user.branchId : sp.branchId ?? undefined

  const branchFilter = branchId
    ? { OR: [{ sourceBranchId: branchId }, { destBranchId: branchId }] }
    : {}

  const where = {
    ...branchFilter,
    ...(status ? { status: status as never } : {}),
    ...(q ? { docNumber: { contains: q } } : {}),
  }

  const [transfers, total, branches] = await Promise.all([
    db.transfer.findMany({
      where,
      include: {
        sourceBranch: { select: { id: true, name: true } },
        destBranch: { select: { id: true, name: true } },
        lines: { select: { qtySent: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.transfer.count({ where }),
    session.user.role === 'BRANCH_MANAGER'
      ? db.branch.findMany({ where: { isActive: true }, select: { id: true, name: true } })
      : Promise.resolve([]),
  ])

  const totalPages = Math.ceil(total / pageSize)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Transfers</h1>
          <p className="text-sm text-gray-500 mt-0.5">{total} transfers</p>
        </div>
        <Link href="/movements/transfers/new">
          <Button>
            <Plus className="h-4 w-4 mr-2" />
            New Transfer
          </Button>
        </Link>
      </div>

      <form method="get" className="flex gap-2 flex-wrap">
        <input
          type="text"
          name="q"
          defaultValue={q}
          placeholder="Search doc number..."
          className="h-9 rounded-md border border-gray-200 px-3 text-sm w-48 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <select
          name="status"
          defaultValue={status ?? ''}
          className="h-9 rounded-md border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">All Statuses</option>
          <option value="DRAFT">Draft</option>
          <option value="IN_TRANSIT">In Transit</option>
          <option value="COMPLETED">Completed</option>
          <option value="DISCREPANCY">Discrepancy</option>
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
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}
        <Button type="submit" variant="outline" size="sm" className="h-9">
          Filter
        </Button>
        {(q || status || branchId) && (
          <Link href="/movements/transfers">
            <Button variant="ghost" size="sm" className="h-9">
              Clear
            </Button>
          </Link>
        )}
      </form>

      {transfers.length === 0 ? (
        <div className="text-center py-12 text-gray-500">
          <p className="text-sm">No transfers found.</p>
          <Link href="/movements/transfers/new" className="mt-2 inline-block">
            <Button size="sm" className="mt-2">
              <Plus className="h-4 w-4 mr-1" />
              Create first transfer
            </Button>
          </Link>
        </div>
      ) : (
        <div className="overflow-x-auto border border-gray-200 rounded-lg">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Doc #</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">From</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">To</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Lines</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Created</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Shipped</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {transfers.map((t) => (
                <tr key={t.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-mono text-xs font-medium text-blue-600">
                    {t.docNumber}
                  </td>
                  <td className="px-4 py-3 text-gray-900">{t.sourceBranch.name}</td>
                  <td className="px-4 py-3 text-gray-600">{t.destBranch.name}</td>
                  <td className="px-4 py-3 text-gray-600">{t.lines.length}</td>
                  <td className="px-4 py-3 text-gray-600">{formatDate(t.createdAt)}</td>
                  <td className="px-4 py-3 text-gray-600">
                    {t.shippedAt ? formatDate(t.shippedAt) : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant="outline" className={STATUS_STYLES[t.status] ?? ''}>
                      {t.status === 'IN_TRANSIT' ? 'In Transit' : t.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/movements/transfers/${t.id}`}
                      className="text-blue-600 hover:underline text-sm"
                    >
                      View
                    </Link>
                  </td>
                </tr>
              ))}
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
