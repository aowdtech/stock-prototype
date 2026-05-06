import Link from 'next/link'
import { redirect } from 'next/navigation'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { formatDate, formatMoney } from '@/lib/format'

export const metadata = { title: 'Approvals — WIND CLINIC Stock' }

const SUBJECT_LABELS: Record<string, string> = {
  STOCK_ISSUE: 'Stock Issue',
  ADJUSTMENT: 'Adjustment',
  COUNT_SESSION: 'Count Session',
  TRANSFER_DISCREPANCY: 'Transfer Discrepancy',
}

const STATUS_STYLES: Record<string, string> = {
  PENDING: 'text-amber-700 border-amber-200 bg-amber-50',
  APPROVED: 'text-green-700 border-green-200 bg-green-50',
  REJECTED: 'text-red-700 border-red-200 bg-red-50',
}

const SUBJECT_HREF: Record<string, (id: string) => string> = {
  STOCK_ISSUE: (id) => `/movements/issues/${id}`,
  ADJUSTMENT: (id) => `/movements/adjustments/${id}`,
  COUNT_SESSION: (id) => `/counts/${id}`,
}

interface Props {
  searchParams: Promise<{ status?: string; page?: string }>
}

export default async function ApprovalsPage({ searchParams }: Props) {
  const session = await getSession()
  if (session.user.role !== 'BRANCH_MANAGER') {
    redirect('/dashboard')
  }

  const sp = await searchParams
  const status = sp.status ?? 'PENDING'
  const page = Math.max(1, parseInt(sp.page ?? '1'))
  const pageSize = 25

  const where = {
    status: status as 'PENDING' | 'APPROVED' | 'REJECTED',
  }

  const [approvals, total, pendingCount] = await Promise.all([
    db.approval.findMany({
      where,
      include: {
        requestedBy: { select: { id: true, fullName: true } },
        approvedBy: { select: { id: true, fullName: true } },
        stockIssue: {
          select: {
            id: true,
            docNumber: true,
            branchId: true,
            branch: { select: { name: true } },
            reason: true,
            totalValue: true,
            occurredAt: true,
          },
        },
        adjustment: {
          select: {
            id: true,
            docNumber: true,
            branchId: true,
            branch: { select: { name: true } },
            reason: true,
            occurredAt: true,
          },
        },
        countSession: {
          select: {
            id: true,
            docNumber: true,
            branchId: true,
            branch: { select: { name: true } },
            type: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.approval.count({ where }),
    db.approval.count({ where: { status: 'PENDING' } }),
  ])

  const totalPages = Math.ceil(total / pageSize)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Approvals</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {pendingCount > 0 ? (
              <span className="text-amber-600 font-medium">{pendingCount} pending</span>
            ) : (
              'No pending approvals'
            )}
          </p>
        </div>
      </div>

      <div className="flex gap-2">
        {(['PENDING', 'APPROVED', 'REJECTED'] as const).map((s) => (
          <Link key={s} href={`?status=${s}`}>
            <Button
              variant={status === s ? 'default' : 'outline'}
              size="sm"
            >
              {s === 'PENDING' ? `Pending${pendingCount > 0 ? ` (${pendingCount})` : ''}` : s.charAt(0) + s.slice(1).toLowerCase()}
            </Button>
          </Link>
        ))}
      </div>

      {approvals.length === 0 ? (
        <EmptyState
          title={`No ${status.toLowerCase()} approvals`}
          description={status === 'PENDING' ? 'All caught up — nothing waiting for your review.' : 'No approvals in this status yet.'}
        />
      ) : (
        <div className="overflow-x-auto border border-gray-200 rounded-lg">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Type</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Document</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Branch</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Requested By</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Value</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Date</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {approvals.map((a) => {
                const subject = a.stockIssue ?? a.adjustment ?? a.countSession
                const subjectHref = subject
                  ? (SUBJECT_HREF[a.subjectType]?.(subject.id) ?? '#')
                  : '#'
                const totalValue =
                  a.subjectType === 'STOCK_ISSUE' && a.stockIssue
                    ? a.stockIssue.totalValue.toString()
                    : null
                const occurredAt =
                  a.stockIssue?.occurredAt ??
                  a.adjustment?.occurredAt ??
                  null
                const branchName =
                  a.stockIssue?.branch.name ??
                  a.adjustment?.branch.name ??
                  a.countSession?.branch.name ??
                  '—'
                const docNumber =
                  a.stockIssue?.docNumber ??
                  a.adjustment?.docNumber ??
                  a.countSession?.docNumber ??
                  '—'

                const isOwnRequest = a.requestedById === session.user.id

                return (
                  <tr key={a.id} className={`hover:bg-gray-50 ${a.status === 'PENDING' && !isOwnRequest ? 'bg-amber-50/30' : ''}`}>
                    <td className="px-4 py-3 text-gray-700">
                      {SUBJECT_LABELS[a.subjectType] ?? a.subjectType}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-medium text-blue-600">
                      {docNumber}
                    </td>
                    <td className="px-4 py-3 text-gray-600">{branchName}</td>
                    <td className="px-4 py-3 text-gray-600">
                      {a.requestedBy.fullName}
                      {isOwnRequest && (
                        <span className="ml-1 text-xs text-gray-400">(you)</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-medium text-gray-900">
                      {totalValue ? formatMoney(totalValue) : '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-600">
                      {occurredAt ? formatDate(occurredAt) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant="outline"
                        className={STATUS_STYLES[a.status] ?? ''}
                      >
                        {a.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={subjectHref}
                        className="text-blue-600 hover:underline text-sm"
                      >
                        {a.status === 'PENDING' && !isOwnRequest ? 'Review' : 'View'}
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
            <Link href={`?status=${status}&page=${page - 1}`}>
              <Button variant="outline" size="sm">Previous</Button>
            </Link>
          )}
          <span className="text-sm text-gray-500 self-center">
            Page {page} of {totalPages}
          </span>
          {page < totalPages && (
            <Link href={`?status=${status}&page=${page + 1}`}>
              <Button variant="outline" size="sm">Next</Button>
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
