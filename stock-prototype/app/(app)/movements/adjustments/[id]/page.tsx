import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { Badge } from '@/components/ui/badge'
import { formatDate, formatMoney, formatQty } from '@/lib/format'
import AdjustmentApprovalActions from './approval-actions'
import Decimal from 'decimal.js'

interface Props {
  params: Promise<{ id: string }>
}

const STATUS_STYLES: Record<string, string> = {
  PENDING_APPROVAL: 'text-amber-700 border-amber-200 bg-amber-50',
  POSTED: 'text-green-700 border-green-200 bg-green-50',
  REJECTED: 'text-red-700 border-red-200 bg-red-50',
}

const REASON_LABELS: Record<string, string> = {
  COUNT_VARIANCE: 'Count Variance',
  DAMAGE: 'Damage',
  EXPIRED_WRITE_OFF: 'Expired Write-off',
  THEFT_LOSS: 'Theft/Loss',
  SYSTEM_CORRECTION: 'System Correction',
  OTHER: 'Other',
}

export default async function AdjustmentDetailPage({ params }: Props) {
  const { id } = await params
  const session = await getSession()
  const canViewCost = session.user.role === 'BRANCH_MANAGER'
  const isManager = session.user.role === 'BRANCH_MANAGER'

  const adj = await db.adjustment.findUnique({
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

  if (!adj) notFound()
  if (session.user.role === 'STOCK_OFFICER' && adj.branchId !== session.user.branchId) {
    notFound()
  }

  const itemIds = [...new Set(adj.lines.map((l) => l.itemId))]
  const items = await db.item.findMany({
    where: { id: { in: itemIds } },
    select: { id: true, name: true, sku: true },
  })
  const itemMap = Object.fromEntries(items.map((i) => [i.id, i]))

  const lotIds = adj.lines.map((l) => l.lotId).filter((id): id is string => id !== null)
  const lots = await db.lot.findMany({
    where: { id: { in: lotIds } },
    select: { id: true, lotNumber: true },
  })
  const lotMap = Object.fromEntries(lots.map((l) => [l.id, l]))

  const canApprove =
    isManager &&
    adj.status === 'PENDING_APPROVAL' &&
    adj.approval?.requestedById !== session.user.id

  const totalValue = adj.lines.reduce(
    (sum, l) => sum.plus(new Decimal(l.lineTotal.toString())),
    new Decimal(0),
  )

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center gap-3">
        <Link href="/movements/adjustments" className="text-gray-500 hover:text-gray-700">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">{adj.docNumber}</h1>
          <p className="text-sm text-gray-500 mt-0.5">Adjustment</p>
        </div>
        <Badge variant="outline" className={`ml-2 ${STATUS_STYLES[adj.status] ?? ''}`}>
          {adj.status === 'PENDING_APPROVAL' ? 'Pending Approval' : adj.status}
        </Badge>
      </div>

      {adj.approval && adj.status === 'PENDING_APPROVAL' && canApprove && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
          <p className="text-sm font-medium text-amber-800 mb-1">Awaiting Your Approval</p>
          <p className="text-xs text-amber-600 mb-3">
            Submitted by {adj.approval.requestedBy.fullName}
          </p>
          <AdjustmentApprovalActions adjustmentId={adj.id} />
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 bg-gray-50 rounded-lg p-4">
        <div>
          <p className="text-xs text-gray-500 uppercase tracking-wide">Branch</p>
          <p className="text-sm font-medium text-gray-900 mt-0.5">{adj.branch.name}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500 uppercase tracking-wide">Reason</p>
          <p className="text-sm font-medium text-gray-900 mt-0.5">
            {REASON_LABELS[adj.reason] ?? adj.reason}
          </p>
        </div>
        <div>
          <p className="text-xs text-gray-500 uppercase tracking-wide">Date</p>
          <p className="text-sm font-medium text-gray-900 mt-0.5">{formatDate(adj.occurredAt)}</p>
        </div>
        {canViewCost && (
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide">Total Value</p>
            <p className="text-sm font-medium text-gray-900 mt-0.5">
              {formatMoney(totalValue.toString())}
            </p>
          </div>
        )}
        {adj.notes && (
          <div className="col-span-2">
            <p className="text-xs text-gray-500 uppercase tracking-wide">Notes</p>
            <p className="text-sm text-gray-700 mt-0.5">{adj.notes}</p>
          </div>
        )}
      </div>

      <div>
        <h2 className="text-sm font-semibold text-gray-700 mb-3">Adjustment Lines</h2>
        <div className="border border-gray-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Item</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Lot #</th>
                <th className="text-right px-4 py-3 font-medium text-gray-700">Qty Delta</th>
                {canViewCost && (
                  <th className="text-right px-4 py-3 font-medium text-gray-700">Value</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {adj.lines.map((line) => {
                const item = itemMap[line.itemId]
                const qtyDelta = new Decimal(line.qtyDelta.toString())
                return (
                  <tr key={line.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-gray-900">{item?.name ?? line.itemId}</p>
                      <p className="text-xs text-gray-500">{item?.sku ?? ''}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-gray-700">
                      {line.lotId ? lotMap[line.lotId]?.lotNumber ?? '—' : '—'}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-medium ${
                        qtyDelta.gt(0) ? 'text-green-700' : 'text-red-700'
                      }`}
                    >
                      {qtyDelta.gt(0) ? '+' : ''}
                      {formatQty(qtyDelta.toString())}
                    </td>
                    {canViewCost && (
                      <td className="px-4 py-3 text-right text-gray-700">
                        {formatMoney(line.lineTotal.toString())}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {adj.approval && (
        <div className="text-xs text-gray-500 pt-2 border-t border-gray-100">
          {adj.approval.status === 'APPROVED' && adj.approval.approvedBy
            ? `Approved by ${adj.approval.approvedBy.fullName}${adj.approval.decidedAt ? ` on ${formatDate(adj.approval.decidedAt)}` : ''}`
            : adj.approval.status === 'REJECTED' && adj.approval.approvedBy
            ? `Rejected by ${adj.approval.approvedBy.fullName}: ${adj.approval.decisionNote}`
            : `Submitted by ${adj.approval.requestedBy.fullName} — awaiting approval`}
        </div>
      )}

      {adj.status === 'PENDING_APPROVAL' && !canApprove && (
        <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 text-sm text-gray-500">
          Waiting for manager approval.
          {adj.approval?.requestedById === session.user.id && (
            <span className="text-amber-600 ml-1">You submitted this — another manager must approve.</span>
          )}
        </div>
      )}
    </div>
  )
}
