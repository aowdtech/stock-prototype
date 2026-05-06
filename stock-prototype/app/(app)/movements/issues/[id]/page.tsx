import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, CheckCircle2, XCircle } from 'lucide-react'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { Badge } from '@/components/ui/badge'
import { formatDate, formatDateTime, formatMoney, formatQty } from '@/lib/format'
import ApprovalActions from './approval-actions'
import Decimal from 'decimal.js'

interface Props {
  params: Promise<{ id: string }>
}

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

export default async function IssueDetailPage({ params }: Props) {
  const { id } = await params
  const session = await getSession()
  const canViewCost = session.user.role === 'BRANCH_MANAGER'
  const isManager = session.user.role === 'BRANCH_MANAGER'

  const issue = await db.stockIssue.findUnique({
    where: { id },
    include: {
      branch: true,
      lines: true,
      movements: {
        include: { item: true, lot: true },
        orderBy: { occurredAt: 'asc' },
      },
      approval: {
        include: {
          requestedBy: { select: { id: true, fullName: true } },
          approvedBy: { select: { id: true, fullName: true } },
        },
      },
    },
  })

  if (!issue) notFound()
  if (session.user.role === 'STOCK_OFFICER' && issue.branchId !== session.user.branchId) {
    notFound()
  }

  const itemIds = [...new Set(issue.lines.map((l) => l.itemId))]
  const items = await db.item.findMany({
    where: { id: { in: itemIds } },
    select: { id: true, name: true, sku: true },
  })
  const itemMap = Object.fromEntries(items.map((i) => [i.id, i]))

  const lotIds = issue.lines
    .map((l) => l.lotId)
    .filter((id): id is string => id !== null)
  const lots = await db.lot.findMany({
    where: { id: { in: lotIds } },
    select: { id: true, lotNumber: true },
  })
  const lotMap = Object.fromEntries(lots.map((l) => [l.id, l]))

  const canApprove =
    isManager &&
    issue.status === 'PENDING_APPROVAL' &&
    issue.approval?.requestedById !== session.user.id

  const totalQty = issue.lines.reduce(
    (sum, l) => sum.plus(new Decimal(l.qty.toString())),
    new Decimal(0),
  )

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center gap-3">
        <Link href="/movements/issues" className="text-gray-500 hover:text-gray-700">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">{issue.docNumber}</h1>
          <p className="text-sm text-gray-500 mt-0.5">Stock Issue</p>
        </div>
        <Badge
          variant="outline"
          className={`ml-2 ${STATUS_STYLES[issue.status] ?? ''}`}
        >
          {issue.status === 'PENDING_APPROVAL' ? 'Pending Approval' : issue.status}
        </Badge>
      </div>

      {issue.approval && issue.status === 'PENDING_APPROVAL' && canApprove && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
          <p className="text-sm font-medium text-amber-800 mb-1">Awaiting Your Approval</p>
          <p className="text-sm text-amber-700">{issue.approval.requestReason}</p>
          <p className="text-xs text-amber-600 mt-1">
            Requested by {issue.approval.requestedBy.fullName}
          </p>
          <ApprovalActions issueId={issue.id} />
        </div>
      )}

      {issue.approval && issue.status === 'REJECTED' && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-3">
          <XCircle className="h-5 w-5 text-red-500 mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-medium text-red-800">Rejected</p>
            {issue.approval.decisionNote && (
              <p className="text-sm text-red-700 mt-0.5">{issue.approval.decisionNote}</p>
            )}
            <p className="text-xs text-red-600 mt-1">
              By {issue.approval.approvedBy?.fullName ?? '—'} on{' '}
              {issue.approval.decidedAt ? formatDateTime(issue.approval.decidedAt) : '—'}
            </p>
          </div>
        </div>
      )}

      {issue.approval && issue.status === 'POSTED' && issue.approval.status === 'APPROVED' && (
        <div className="bg-green-50 border border-green-200 rounded-lg p-4 flex items-start gap-3">
          <CheckCircle2 className="h-5 w-5 text-green-500 mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-medium text-green-800">Approved</p>
            {issue.approval.decisionNote && (
              <p className="text-sm text-green-700 mt-0.5">{issue.approval.decisionNote}</p>
            )}
            <p className="text-xs text-green-600 mt-1">
              By {issue.approval.approvedBy?.fullName ?? '—'} on{' '}
              {issue.approval.decidedAt ? formatDateTime(issue.approval.decidedAt) : '—'}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 bg-gray-50 rounded-lg p-4">
        <div>
          <p className="text-xs text-gray-500 uppercase tracking-wide">Branch</p>
          <p className="text-sm font-medium text-gray-900 mt-0.5">{issue.branch.name}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500 uppercase tracking-wide">Reason</p>
          <p className="text-sm font-medium text-gray-900 mt-0.5">
            {ISSUE_REASON_LABELS[issue.reason] ?? issue.reason}
          </p>
        </div>
        <div>
          <p className="text-xs text-gray-500 uppercase tracking-wide">Date</p>
          <p className="text-sm font-medium text-gray-900 mt-0.5">{formatDate(issue.occurredAt)}</p>
        </div>
        {issue.reference && (
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide">Reference</p>
            <p className="text-sm font-medium text-gray-900 mt-0.5">{issue.reference}</p>
          </div>
        )}
        {canViewCost && (
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide">Total Value</p>
            <p className="text-sm font-medium text-gray-900 mt-0.5">
              {formatMoney(issue.totalValue.toString())}
            </p>
          </div>
        )}
        {issue.notes && (
          <div className="col-span-2">
            <p className="text-xs text-gray-500 uppercase tracking-wide">Notes</p>
            <p className="text-sm text-gray-700 mt-0.5">{issue.notes}</p>
          </div>
        )}
      </div>

      <div>
        <h2 className="text-sm font-semibold text-gray-700 mb-3">Issue Lines</h2>
        <div className="border border-gray-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Item</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Lot #</th>
                <th className="text-right px-4 py-3 font-medium text-gray-700">Qty</th>
                {canViewCost && (
                  <>
                    <th className="text-right px-4 py-3 font-medium text-gray-700">Unit Cost</th>
                    <th className="text-right px-4 py-3 font-medium text-gray-700">Total</th>
                  </>
                )}
                <th className="text-left px-4 py-3 font-medium text-gray-700">FEFO</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {issue.lines.map((line) => {
                const item = itemMap[line.itemId]
                return (
                  <tr key={line.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-gray-900">{item?.name ?? line.itemId}</p>
                      <p className="text-xs text-gray-500">{item?.sku ?? ''}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-gray-700">
                      {line.lotId ? lotMap[line.lotId]?.lotNumber ?? line.lotId : '—'}
                    </td>
                    <td className="px-4 py-3 text-right text-gray-900">
                      {formatQty(line.qty.toString())}
                    </td>
                    {canViewCost && (
                      <>
                        <td className="px-4 py-3 text-right text-gray-700">
                          {formatMoney(line.unitCost.toString())}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-gray-900">
                          {formatMoney(line.lineTotal.toString())}
                        </td>
                      </>
                    )}
                    <td className="px-4 py-3">
                      {line.fefoOverridden ? (
                        <span
                          className="text-xs text-amber-700 font-medium"
                          title={line.overrideReason ?? undefined}
                        >
                          Overridden
                        </span>
                      ) : (
                        <span className="text-xs text-gray-400">FEFO</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
            {canViewCost && (
              <tfoot className="bg-gray-50 border-t border-gray-200">
                <tr>
                  <td colSpan={4} className="px-4 py-3 text-right font-semibold text-gray-700">
                    Total
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-gray-900">
                    {formatMoney(issue.totalValue.toString())}
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {issue.movements.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-gray-700 mb-3">Posted Movements</h2>
          <div className="border border-gray-200 rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-gray-700">Item</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-700">Lot #</th>
                  <th className="text-right px-4 py-3 font-medium text-gray-700">Qty</th>
                  {canViewCost && (
                    <th className="text-right px-4 py-3 font-medium text-gray-700">Total Cost</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {issue.movements.map((m) => (
                  <tr key={m.id.toString()}>
                    <td className="px-4 py-3 font-medium text-gray-900">{m.item.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-gray-600">
                      {m.lot?.lotNumber ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-right text-red-700 font-medium">
                      {formatQty(m.qtyDelta.toString())}
                    </td>
                    {canViewCost && (
                      <td className="px-4 py-3 text-right text-gray-700">
                        {formatMoney(m.totalCost.toString())}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="text-xs text-gray-500 pt-2 border-t border-gray-100">
        Total qty: {formatQty(totalQty.toString())}
      </div>
    </div>
  )
}
