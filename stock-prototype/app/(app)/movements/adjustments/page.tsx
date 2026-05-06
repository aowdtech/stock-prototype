import Link from 'next/link'
import { Plus } from 'lucide-react'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { formatDate, formatMoney } from '@/lib/format'
import Decimal from 'decimal.js'

export const metadata = { title: 'Adjustments — WIND CLINIC Stock' }

const STATUS_STYLES: Record<string, string> = {
  PENDING_APPROVAL: 'text-amber-700 border-amber-200 bg-amber-50',
  POSTED: 'text-green-700 border-green-200 bg-green-50',
  REJECTED: 'text-red-700 border-red-200 bg-red-50',
  CANCELLED: 'text-gray-400 border-gray-200 bg-gray-50',
}

const REASON_LABELS: Record<string, string> = {
  COUNT_VARIANCE: 'Count Variance',
  DAMAGE: 'Damage',
  EXPIRED_WRITE_OFF: 'Expired Write-off',
  THEFT_LOSS: 'Theft/Loss',
  SYSTEM_CORRECTION: 'System Correction',
  OTHER: 'Other',
}

interface Props {
  searchParams: Promise<{ page?: string; branchId?: string; status?: string }>
}

export default async function AdjustmentsPage({ searchParams }: Props) {
  const session = await getSession()
  const sp = await searchParams
  const page = Math.max(1, parseInt(sp.page ?? '1'))
  const pageSize = 25
  const status = sp.status ?? undefined
  const branchId =
    session.user.role === 'STOCK_OFFICER' ? session.user.branchId : sp.branchId ?? undefined

  const canViewCost = session.user.role === 'BRANCH_MANAGER'

  const where = {
    ...(branchId ? { branchId } : {}),
    ...(status ? { status: status as never } : {}),
  }

  const [adjustments, total, branches] = await Promise.all([
    db.adjustment.findMany({
      where,
      include: {
        branch: { select: { id: true, name: true } },
        lines: { select: { qtyDelta: true, lineTotal: true } },
        approval: { select: { status: true } },
      },
      orderBy: { occurredAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.adjustment.count({ where }),
    session.user.role === 'BRANCH_MANAGER'
      ? db.branch.findMany({ where: { isActive: true }, select: { id: true, name: true } })
      : Promise.resolve([]),
  ])

  const totalPages = Math.ceil(total / pageSize)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Adjustments</h1>
          <p className="text-sm text-gray-500 mt-0.5">{total} adjustments</p>
        </div>
        <Link href="/movements/adjustments/new">
          <Button>
            <Plus className="h-4 w-4 mr-2" />
            New Adjustment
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
          <option value="PENDING_APPROVAL">Pending Approval</option>
          <option value="POSTED">Posted</option>
          <option value="REJECTED">Rejected</option>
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
          <Link href="/movements/adjustments">
            <Button variant="ghost" size="sm" className="h-9">Clear</Button>
          </Link>
        )}
      </form>

      {adjustments.length === 0 ? (
        <EmptyState
          title="No adjustments found"
          description="Try adjusting your filters, or create a new stock adjustment."
          action={
            <Link href="/movements/adjustments/new">
              <Button size="sm"><Plus className="h-4 w-4 mr-1" />New Adjustment</Button>
            </Link>
          }
        />
      ) : (
        <div className="overflow-x-auto border border-gray-200 rounded-lg">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Doc #</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Branch</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Reason</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Date</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Lines</th>
                {canViewCost && (
                  <th className="text-right px-4 py-3 font-medium text-gray-700">Value</th>
                )}
                <th className="text-left px-4 py-3 font-medium text-gray-700">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {adjustments.map((a) => {
                const totalValue = a.lines.reduce(
                  (sum, l) => sum.plus(new Decimal(l.lineTotal.toString())),
                  new Decimal(0),
                )
                return (
                  <tr key={a.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-blue-600">
                      {a.docNumber}
                    </td>
                    <td className="px-4 py-3 text-gray-900">{a.branch.name}</td>
                    <td className="px-4 py-3 text-gray-600">
                      {REASON_LABELS[a.reason] ?? a.reason}
                    </td>
                    <td className="px-4 py-3 text-gray-600">{formatDate(a.occurredAt)}</td>
                    <td className="px-4 py-3 text-gray-600">{a.lines.length}</td>
                    {canViewCost && (
                      <td className="px-4 py-3 text-right font-medium text-gray-900">
                        {formatMoney(totalValue.toString())}
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <Badge variant="outline" className={STATUS_STYLES[a.status] ?? ''}>
                        {a.status === 'PENDING_APPROVAL' ? 'Pending' : a.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/movements/adjustments/${a.id}`}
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
            <Link href={`?page=${page - 1}${status ? `&status=${status}` : ''}`}>
              <Button variant="outline" size="sm">Previous</Button>
            </Link>
          )}
          <span className="text-sm text-gray-500 self-center">Page {page} of {totalPages}</span>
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
