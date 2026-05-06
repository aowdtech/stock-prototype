import Link from 'next/link'
import { Plus } from 'lucide-react'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { formatDate, formatMoney } from '@/lib/format'
import Decimal from 'decimal.js'

export const metadata = { title: 'Stock Issues — WIND CLINIC Stock' }

const ISSUE_REASON_LABELS: Record<string, string> = {
  USED_IN_TREATMENT: 'Used in Treatment',
  DAMAGED: 'Damaged',
  EXPIRED: 'Expired',
  SAMPLE: 'Sample',
  INTERNAL_USE: 'Internal Use',
  OTHER: 'Other',
}

const STATUS_STYLES: Record<string, string> = {
  POSTED: 'text-green-700 border-green-200 bg-green-50',
  PENDING_APPROVAL: 'text-amber-700 border-amber-200 bg-amber-50',
  REJECTED: 'text-red-700 border-red-200 bg-red-50',
  CANCELLED: 'text-gray-600 border-gray-200 bg-gray-50',
}

interface Props {
  searchParams: Promise<{ page?: string; q?: string; branchId?: string; status?: string; reason?: string }>
}

export default async function IssuesPage({ searchParams }: Props) {
  const session = await getSession()
  const sp = await searchParams
  const page = Math.max(1, parseInt(sp.page ?? '1'))
  const pageSize = 25
  const q = sp.q ?? undefined
  const status = sp.status ?? undefined
  const reason = sp.reason ?? undefined
  const branchId =
    session.user.role === 'STOCK_OFFICER'
      ? session.user.branchId
      : sp.branchId ?? undefined

  const canViewCost = session.user.role === 'BRANCH_MANAGER'

  const where = {
    ...(branchId ? { branchId } : {}),
    ...(status ? { status: status as never } : {}),
    ...(reason ? { reason: reason as never } : {}),
    ...(q
      ? {
          OR: [
            { docNumber: { contains: q } },
            { reference: { contains: q } },
          ],
        }
      : {}),
  }

  const [issues, total, branches] = await Promise.all([
    db.stockIssue.findMany({
      where,
      include: {
        branch: { select: { id: true, name: true } },
        lines: { select: { qty: true, lineTotal: true } },
        approval: { select: { status: true } },
      },
      orderBy: { occurredAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.stockIssue.count({ where }),
    session.user.role === 'BRANCH_MANAGER'
      ? db.branch.findMany({ where: { isActive: true }, select: { id: true, name: true } })
      : Promise.resolve([]),
  ])

  const totalPages = Math.ceil(total / pageSize)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Stock Issues</h1>
          <p className="text-sm text-gray-500 mt-0.5">{total} issues</p>
        </div>
        <Link href="/movements/issues/new">
          <Button>
            <Plus className="h-4 w-4 mr-2" />
            New Issue
          </Button>
        </Link>
      </div>

      <form method="get" className="flex gap-2 flex-wrap">
        <input
          type="text"
          name="q"
          defaultValue={q}
          placeholder="Search doc number, reference..."
          className="h-9 rounded-md border border-gray-200 px-3 text-sm w-64 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <select
          name="status"
          defaultValue={status ?? ''}
          className="h-9 rounded-md border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">All Statuses</option>
          <option value="POSTED">Posted</option>
          <option value="PENDING_APPROVAL">Pending Approval</option>
          <option value="REJECTED">Rejected</option>
        </select>
        <select
          name="reason"
          defaultValue={reason ?? ''}
          className="h-9 rounded-md border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">All Reasons</option>
          {Object.entries(ISSUE_REASON_LABELS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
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
        {(q || branchId || status || reason) && (
          <Link href="/movements/issues">
            <Button variant="ghost" size="sm" className="h-9">
              Clear
            </Button>
          </Link>
        )}
      </form>

      {issues.length === 0 ? (
        <div className="text-center py-12 text-gray-500">
          <p className="text-sm">No issues found.</p>
          <Link href="/movements/issues/new" className="mt-2 inline-block">
            <Button size="sm" className="mt-2">
              <Plus className="h-4 w-4 mr-1" />
              Create first issue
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
                <th className="text-left px-4 py-3 font-medium text-gray-700">Reason</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Date</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Lines</th>
                {canViewCost && (
                  <th className="text-right px-4 py-3 font-medium text-gray-700">Total Value</th>
                )}
                <th className="text-left px-4 py-3 font-medium text-gray-700">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {issues.map((issue) => {
                const totalValue = issue.lines.reduce(
                  (sum, l) => sum.plus(new Decimal(l.lineTotal.toString())),
                  new Decimal(0),
                )
                return (
                  <tr key={issue.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-blue-600">
                      {issue.docNumber}
                    </td>
                    <td className="px-4 py-3 text-gray-900">{issue.branch.name}</td>
                    <td className="px-4 py-3 text-gray-600">
                      {ISSUE_REASON_LABELS[issue.reason] ?? issue.reason}
                    </td>
                    <td className="px-4 py-3 text-gray-600">{formatDate(issue.occurredAt)}</td>
                    <td className="px-4 py-3 text-gray-600">{issue.lines.length}</td>
                    {canViewCost && (
                      <td className="px-4 py-3 text-right font-medium text-gray-900">
                        {formatMoney(totalValue.toString())}
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <Badge
                        variant="outline"
                        className={STATUS_STYLES[issue.status] ?? ''}
                      >
                        {issue.status === 'PENDING_APPROVAL' ? 'Pending' : issue.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/movements/issues/${issue.id}`}
                        className="text-blue-600 hover:underline text-sm"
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
            <Link href={`?page=${page - 1}${q ? `&q=${q}` : ''}${status ? `&status=${status}` : ''}`}>
              <Button variant="outline" size="sm">Previous</Button>
            </Link>
          )}
          <span className="text-sm text-gray-500 self-center">
            Page {page} of {totalPages}
          </span>
          {page < totalPages && (
            <Link href={`?page=${page + 1}${q ? `&q=${q}` : ''}${status ? `&status=${status}` : ''}`}>
              <Button variant="outline" size="sm">Next</Button>
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
