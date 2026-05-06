import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { Badge } from '@/components/ui/badge'
import { formatDate, formatQty } from '@/lib/format'
import CountActions from './count-actions'
import Decimal from 'decimal.js'
import { THRESHOLDS } from '@/lib/thresholds'

interface Props {
  params: Promise<{ id: string }>
}

const STATUS_STYLES: Record<string, string> = {
  IN_PROGRESS: 'text-blue-700 border-blue-200 bg-blue-50',
  PENDING_APPROVAL: 'text-amber-700 border-amber-200 bg-amber-50',
  COMPLETED: 'text-green-700 border-green-200 bg-green-50',
  CANCELLED: 'text-gray-400 border-gray-200 bg-gray-50',
}

export default async function CountDetailPage({ params }: Props) {
  const { id } = await params
  const session = await getSession()
  const canViewCost = session.user.role === 'BRANCH_MANAGER'
  const isManager = session.user.role === 'BRANCH_MANAGER'

  const cs = await db.countSession.findUnique({
    where: { id },
    include: {
      branch: true,
      lines: { orderBy: { id: 'asc' } },
      approval: {
        include: {
          requestedBy: { select: { id: true, fullName: true } },
          approvedBy: { select: { id: true, fullName: true } },
        },
      },
    },
  })

  if (!cs) notFound()
  if (session.user.role === 'STOCK_OFFICER' && cs.branchId !== session.user.branchId) {
    notFound()
  }

  const itemIds = [...new Set(cs.lines.map((l) => l.itemId))]
  const items = await db.item.findMany({
    where: { id: { in: itemIds } },
    select: { id: true, name: true, sku: true },
  })
  const itemMap = Object.fromEntries(items.map((i) => [i.id, i]))

  const lotIds = cs.lines.map((l) => l.lotId).filter((id): id is string => id !== null)
  const lots = await db.lot.findMany({
    where: { id: { in: lotIds } },
    select: { id: true, lotNumber: true },
  })
  const lotMap = Object.fromEntries(lots.map((l) => [l.id, l]))

  const avgCostMap: Record<string, Decimal> = {}
  if (canViewCost) {
    const sohRecords = await db.stockOnHand.findMany({
      where: { branchId: cs.branchId, itemId: { in: itemIds } },
      select: { itemId: true, averageCost: true },
    })
    for (const r of sohRecords) {
      avgCostMap[r.itemId] = new Decimal(r.averageCost.toString())
    }
  }

  const canCount = cs.status === 'IN_PROGRESS'
  const canSubmit =
    cs.status === 'IN_PROGRESS' &&
    cs.lines.every((l) => l.countedQty !== null)
  const canApprove =
    isManager &&
    cs.status === 'PENDING_APPROVAL' &&
    cs.approval?.requestedById !== session.user.id

  const countedCount = cs.lines.filter((l) => l.countedQty !== null).length
  const recountCount = cs.lines.filter((l) => l.needsRecount).length

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex items-center gap-3">
        <Link href="/counts" className="text-gray-500 hover:text-gray-700">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">{cs.docNumber}</h1>
          <p className="text-sm text-gray-500 mt-0.5">Stock Count — {cs.branch.name}</p>
        </div>
        <Badge variant="outline" className={`ml-2 ${STATUS_STYLES[cs.status] ?? ''}`}>
          {cs.status === 'IN_PROGRESS' ? 'In Progress' :
           cs.status === 'PENDING_APPROVAL' ? 'Pending Approval' : cs.status}
        </Badge>
      </div>

      <div className="grid grid-cols-4 gap-4">
        <div className="bg-gray-50 rounded-lg p-3 text-center">
          <p className="text-2xl font-bold text-gray-900">{cs.lines.length}</p>
          <p className="text-xs text-gray-500 mt-0.5">Total Lines</p>
        </div>
        <div className="bg-blue-50 rounded-lg p-3 text-center">
          <p className="text-2xl font-bold text-blue-700">{countedCount}</p>
          <p className="text-xs text-gray-500 mt-0.5">Counted</p>
        </div>
        <div className={`rounded-lg p-3 text-center ${recountCount > 0 ? 'bg-amber-50' : 'bg-gray-50'}`}>
          <p className={`text-2xl font-bold ${recountCount > 0 ? 'text-amber-700' : 'text-gray-400'}`}>{recountCount}</p>
          <p className="text-xs text-gray-500 mt-0.5">Need Recount</p>
        </div>
        <div className="bg-gray-50 rounded-lg p-3 text-center">
          <p className="text-sm font-medium text-gray-700 mt-1">
            {cs.isBlind ? 'Blind Count' : 'Open Count'}
          </p>
          <p className="text-xs text-gray-500 mt-0.5">{cs.type}</p>
        </div>
      </div>

      {cs.approval && cs.status === 'PENDING_APPROVAL' && canApprove && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
          <p className="text-sm font-medium text-amber-800 mb-1">Awaiting Your Approval</p>
          <p className="text-xs text-amber-600">
            Submitted by {cs.approval.requestedBy.fullName} on {formatDate(cs.approval.createdAt)}
          </p>
          <CountActions sessionId={cs.id} status={cs.status} canApprove={canApprove} canSubmit={false} canCount={false} />
        </div>
      )}

      {cs.status === 'IN_PROGRESS' && (
        <CountActions
          sessionId={cs.id}
          status={cs.status}
          canApprove={false}
          canSubmit={canSubmit}
          canCount={canCount}
        />
      )}

      <div>
        <h2 className="text-sm font-semibold text-gray-700 mb-3">Count Lines</h2>
        <div className="border border-gray-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Item</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Lot #</th>
                {!cs.isBlind && (
                  <th className="text-right px-4 py-3 font-medium text-gray-700">System Qty</th>
                )}
                <th className="text-right px-4 py-3 font-medium text-gray-700">Counted Qty</th>
                <th className="text-right px-4 py-3 font-medium text-gray-700">Variance</th>
                {canViewCost && (
                  <th className="text-right px-4 py-3 font-medium text-gray-700">Value</th>
                )}
                <th className="text-left px-4 py-3 font-medium text-gray-700">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {cs.lines.map((line) => {
                const item = itemMap[line.itemId]
                const avgCost = avgCostMap[line.itemId] ?? new Decimal(0)
                const varQty = line.varianceQty ? new Decimal(line.varianceQty.toString()) : null
                const varValue = varQty && canViewCost ? varQty.abs().times(avgCost) : null

                const pctVariance = varQty && line.systemQty
                  ? varQty.abs().div(new Decimal(line.systemQty.toString()).plus(0.0001))
                  : new Decimal(0)

                const flagged =
                  varQty !== null &&
                  (pctVariance.gt(THRESHOLDS.COUNT_VARIANCE_PCT) ||
                    (varValue !== null && varValue.gt(THRESHOLDS.COUNT_VARIANCE_VALUE)))

                return (
                  <tr
                    key={line.id}
                    className={line.needsRecount ? 'bg-amber-50' : ''}
                  >
                    <td className="px-4 py-3">
                      <p className="font-medium text-gray-900">{item?.name ?? line.itemId}</p>
                      <p className="text-xs text-gray-500">{item?.sku ?? ''}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-gray-600">
                      {line.lotId ? lotMap[line.lotId]?.lotNumber ?? '—' : '—'}
                    </td>
                    {!cs.isBlind && (
                      <td className="px-4 py-3 text-right text-gray-600">
                        {formatQty(line.systemQty.toString())}
                      </td>
                    )}
                    <td className="px-4 py-3 text-right">
                      {line.countedQty !== null ? (
                        <span className="text-gray-900 font-medium">
                          {formatQty(line.countedQty.toString())}
                        </span>
                      ) : (
                        <span className="text-gray-400 italic text-xs">not counted</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {varQty !== null ? (
                        <span
                          className={`font-medium ${
                            varQty.isZero()
                              ? 'text-gray-400'
                              : varQty.gt(0)
                              ? 'text-green-700'
                              : 'text-red-700'
                          }`}
                        >
                          {varQty.gt(0) ? '+' : ''}
                          {formatQty(varQty.toString())}
                        </span>
                      ) : (
                        <span className="text-gray-300">—</span>
                      )}
                    </td>
                    {canViewCost && (
                      <td className="px-4 py-3 text-right text-gray-600">
                        {varValue ? `฿${parseFloat(varValue.toString()).toLocaleString('th-TH', { minimumFractionDigits: 2 })}` : '—'}
                      </td>
                    )}
                    <td className="px-4 py-3">
                      {line.needsRecount ? (
                        <span className="text-xs text-amber-700 font-medium">
                          {flagged ? '⚠ Recount' : 'Recount'}
                        </span>
                      ) : line.countedQty !== null ? (
                        <span className="text-xs text-green-600">✓ OK</span>
                      ) : (
                        <span className="text-xs text-gray-400">Pending</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {cs.status === 'COMPLETED' && cs.approval?.approvedBy && (
        <div className="text-xs text-gray-500">
          Approved by {cs.approval.approvedBy.fullName}
          {cs.completedAt && ` on ${formatDate(cs.completedAt)}`}
          {cs.approval.decisionNote && ` — "${cs.approval.decisionNote}"`}
        </div>
      )}
    </div>
  )
}
