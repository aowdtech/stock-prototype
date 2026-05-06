import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { Badge } from '@/components/ui/badge'
import { formatDate, formatMoney, formatQty } from '@/lib/format'
import TransferActions from './transfer-actions'
import Decimal from 'decimal.js'

interface Props {
  params: Promise<{ id: string }>
}

const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'text-gray-600 border-gray-200 bg-gray-50',
  IN_TRANSIT: 'text-blue-700 border-blue-200 bg-blue-50',
  COMPLETED: 'text-green-700 border-green-200 bg-green-50',
  DISCREPANCY: 'text-red-700 border-red-200 bg-red-50',
  CANCELLED: 'text-gray-400 border-gray-200 bg-gray-50',
}

export default async function TransferDetailPage({ params }: Props) {
  const { id } = await params
  const session = await getSession()
  const canViewCost = session.user.role === 'BRANCH_MANAGER'

  const transfer = await db.transfer.findUnique({
    where: { id },
    include: {
      sourceBranch: true,
      destBranch: true,
      lines: true,
      movements: {
        include: { item: true, lot: true },
        orderBy: { occurredAt: 'asc' },
      },
    },
  })

  if (!transfer) notFound()
  if (
    session.user.role === 'STOCK_OFFICER' &&
    transfer.sourceBranchId !== session.user.branchId &&
    transfer.destBranchId !== session.user.branchId
  ) {
    notFound()
  }

  const itemIds = [...new Set(transfer.lines.map((l) => l.itemId))]
  const items = await db.item.findMany({
    where: { id: { in: itemIds } },
    select: { id: true, name: true, sku: true },
  })
  const itemMap = Object.fromEntries(items.map((i) => [i.id, i]))

  const lotIds = transfer.lines
    .map((l) => l.lotId)
    .filter((id): id is string => id !== null)
  const lots = await db.lot.findMany({
    where: { id: { in: lotIds } },
    select: { id: true, lotNumber: true },
  })
  const lotMap = Object.fromEntries(lots.map((l) => [l.id, l]))

  const isSourceOfficer =
    session.user.role === 'STOCK_OFFICER' &&
    transfer.sourceBranchId === session.user.branchId
  const isDestOfficer =
    session.user.role === 'STOCK_OFFICER' &&
    transfer.destBranchId === session.user.branchId
  const isManager = session.user.role === 'BRANCH_MANAGER'

  const canShip =
    transfer.status === 'DRAFT' && (isManager || isSourceOfficer)
  const canReceive =
    transfer.status === 'IN_TRANSIT' && (isManager || isDestOfficer)
  const canCancel =
    transfer.status === 'DRAFT' && (isManager || isSourceOfficer)

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center gap-3">
        <Link href="/movements/transfers" className="text-gray-500 hover:text-gray-700">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">{transfer.docNumber}</h1>
          <p className="text-sm text-gray-500 mt-0.5">Transfer</p>
        </div>
        <Badge variant="outline" className={`ml-2 ${STATUS_STYLES[transfer.status] ?? ''}`}>
          {transfer.status === 'IN_TRANSIT' ? 'In Transit' : transfer.status}
        </Badge>
      </div>

      <div className="grid grid-cols-3 gap-4 bg-gray-50 rounded-lg p-4">
        <div>
          <p className="text-xs text-gray-500 uppercase tracking-wide">From</p>
          <p className="text-sm font-medium text-gray-900 mt-0.5">{transfer.sourceBranch.name}</p>
        </div>
        <div className="flex items-center justify-center">
          <ArrowRight className="h-5 w-5 text-gray-400" />
        </div>
        <div>
          <p className="text-xs text-gray-500 uppercase tracking-wide">To</p>
          <p className="text-sm font-medium text-gray-900 mt-0.5">{transfer.destBranch.name}</p>
        </div>
        {transfer.shippedAt && (
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide">Shipped</p>
            <p className="text-sm font-medium text-gray-900 mt-0.5">
              {formatDate(transfer.shippedAt)}
            </p>
          </div>
        )}
        {transfer.receivedAt && (
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide">Received</p>
            <p className="text-sm font-medium text-gray-900 mt-0.5">
              {formatDate(transfer.receivedAt)}
            </p>
          </div>
        )}
        {transfer.notes && (
          <div className="col-span-3">
            <p className="text-xs text-gray-500 uppercase tracking-wide">Notes</p>
            <p className="text-sm text-gray-700 mt-0.5">{transfer.notes}</p>
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-6">
        <div className="col-span-2">
          <h2 className="text-sm font-semibold text-gray-700 mb-3">Transfer Lines</h2>
          <div className="border border-gray-200 rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-gray-700">Item</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-700">Lot #</th>
                  <th className="text-right px-4 py-3 font-medium text-gray-700">Sent</th>
                  <th className="text-right px-4 py-3 font-medium text-gray-700">Received</th>
                  {canViewCost && (
                    <th className="text-right px-4 py-3 font-medium text-gray-700">Unit Cost</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {transfer.lines.map((line) => {
                  const item = itemMap[line.itemId]
                  const hasDiscrepancy =
                    line.qtyReceived !== null &&
                    !new Decimal(line.qtyReceived.toString()).eq(
                      new Decimal(line.qtySent.toString()),
                    )
                  return (
                    <tr key={line.id} className={hasDiscrepancy ? 'bg-red-50' : ''}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-gray-900">{item?.name ?? line.itemId}</p>
                        <p className="text-xs text-gray-500">{item?.sku ?? ''}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-gray-700">
                        {line.lotId ? lotMap[line.lotId]?.lotNumber ?? '—' : '—'}
                      </td>
                      <td className="px-4 py-3 text-right text-gray-900">
                        {formatQty(line.qtySent.toString())}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {line.qtyReceived !== null ? (
                          <span className={hasDiscrepancy ? 'text-red-700 font-medium' : 'text-gray-900'}>
                            {formatQty(line.qtyReceived.toString())}
                            {hasDiscrepancy && (
                              <span className="ml-1 text-xs">⚠ discrepancy</span>
                            )}
                          </span>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      {canViewCost && (
                        <td className="px-4 py-3 text-right text-gray-600">
                          {formatMoney(line.unitCost.toString())}
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>

        {(canShip || canReceive || canCancel) && (
          <div>
            <h2 className="text-sm font-semibold text-gray-700 mb-3">Actions</h2>
            <TransferActions
              transferId={transfer.id}
              canShip={canShip}
              canReceive={canReceive}
              canCancel={canCancel}
              lines={transfer.lines.map((l) => ({
                id: l.id,
                itemName: itemMap[l.itemId]?.name ?? l.itemId,
                lotNumber: l.lotId ? lotMap[l.lotId]?.lotNumber ?? null : null,
                qtySent: l.qtySent.toString(),
                qtyReceived: l.qtyReceived?.toString() ?? null,
              }))}
            />
          </div>
        )}
      </div>

      {transfer.movements.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-gray-700 mb-3">Posted Movements</h2>
          <div className="border border-gray-200 rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-gray-700">Type</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-700">Item</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-700">Lot #</th>
                  <th className="text-right px-4 py-3 font-medium text-gray-700">Qty</th>
                  {canViewCost && (
                    <th className="text-right px-4 py-3 font-medium text-gray-700">Total</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {transfer.movements.map((m) => (
                  <tr key={m.id.toString()}>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs font-medium ${m.type === 'TRANSFER_OUT' ? 'text-red-700' : 'text-green-700'}`}
                      >
                        {m.type === 'TRANSFER_OUT' ? 'OUT' : 'IN'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-gray-900">{m.item.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-gray-600">
                      {m.lot?.lotNumber ?? '—'}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-medium ${m.type === 'TRANSFER_OUT' ? 'text-red-700' : 'text-green-700'}`}
                    >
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
    </div>
  )
}
