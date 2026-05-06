import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { Badge } from '@/components/ui/badge'
import { formatDate, formatMoney, formatQty } from '@/lib/format'
import Decimal from 'decimal.js'

interface Props {
  params: Promise<{ id: string }>
}

export default async function ReceiptDetailPage({ params }: Props) {
  const { id } = await params
  const session = await getSession()
  const canViewCost = session.user.role === 'BRANCH_MANAGER'

  const receipt = await db.goodsReceipt.findUnique({
    where: { id },
    include: {
      branch: true,
      supplier: true,
      lines: {
        include: {
          receipt: { select: { branchId: true } },
        },
      },
      movements: {
        include: { item: true, lot: true },
        orderBy: { occurredAt: 'asc' },
      },
    },
  })

  if (!receipt) notFound()
  if (session.user.role === 'STOCK_OFFICER' && receipt.branchId !== session.user.branchId) {
    notFound()
  }

  const itemIds = [...new Set(receipt.lines.map((l) => l.itemId))]
  const items = await db.item.findMany({
    where: { id: { in: itemIds } },
    select: { id: true, name: true, sku: true },
  })
  const itemMap = Object.fromEntries(items.map((i) => [i.id, i]))

  const totalValue = receipt.lines.reduce(
    (sum, l) => sum.plus(new Decimal(l.lineTotal.toString())),
    new Decimal(0),
  )

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center gap-3">
        <Link href="/movements/receipts" className="text-gray-500 hover:text-gray-700">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">{receipt.docNumber}</h1>
          <p className="text-sm text-gray-500 mt-0.5">Goods Receipt</p>
        </div>
        <Badge variant="outline" className="ml-2 text-green-700 border-green-200 bg-green-50">
          {receipt.status}
        </Badge>
      </div>

      <div className="grid grid-cols-2 gap-4 bg-gray-50 rounded-lg p-4">
        <div>
          <p className="text-xs text-gray-500 uppercase tracking-wide">Branch</p>
          <p className="text-sm font-medium text-gray-900 mt-0.5">{receipt.branch.name}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500 uppercase tracking-wide">Supplier</p>
          <p className="text-sm font-medium text-gray-900 mt-0.5">{receipt.supplier.name}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500 uppercase tracking-wide">Received Date</p>
          <p className="text-sm font-medium text-gray-900 mt-0.5">{formatDate(receipt.receivedDate)}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500 uppercase tracking-wide">Invoice</p>
          <p className="text-sm font-medium text-gray-900 mt-0.5">
            {receipt.invoiceNumber ?? '—'}
          </p>
        </div>
        {receipt.poReference && (
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide">PO Reference</p>
            <p className="text-sm font-medium text-gray-900 mt-0.5">{receipt.poReference}</p>
          </div>
        )}
        {canViewCost && receipt.invoiceAmount && (
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wide">Invoice Amount</p>
            <p className="text-sm font-medium text-gray-900 mt-0.5">
              {formatMoney(receipt.invoiceAmount.toString())}
              {receipt.isVatIncluded && (
                <span className="text-xs text-gray-500 ml-1">
                  (incl. {receipt.vatRate.toString()}% VAT)
                </span>
              )}
            </p>
          </div>
        )}
        {receipt.notes && (
          <div className="col-span-2">
            <p className="text-xs text-gray-500 uppercase tracking-wide">Notes</p>
            <p className="text-sm text-gray-700 mt-0.5">{receipt.notes}</p>
          </div>
        )}
      </div>

      <div>
        <h2 className="text-sm font-semibold text-gray-700 mb-3">Receipt Lines</h2>
        <div className="border border-gray-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Item</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Lot #</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Expiry</th>
                <th className="text-right px-4 py-3 font-medium text-gray-700">Qty</th>
                {canViewCost && (
                  <>
                    <th className="text-right px-4 py-3 font-medium text-gray-700">Unit Cost</th>
                    <th className="text-right px-4 py-3 font-medium text-gray-700">Total</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {receipt.lines.map((line) => {
                const item = itemMap[line.itemId]
                return (
                  <tr key={line.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-gray-900">{item?.name ?? line.itemId}</p>
                      <p className="text-xs text-gray-500">{item?.sku ?? ''}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-gray-700">{line.lotNumber}</td>
                    <td className="px-4 py-3 text-gray-600">{formatDate(line.expiryDate)}</td>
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
                  </tr>
                )
              })}
            </tbody>
            {canViewCost && (
              <tfoot className="bg-gray-50 border-t border-gray-200">
                <tr>
                  <td colSpan={5} className="px-4 py-3 text-right font-semibold text-gray-700">
                    Total
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-gray-900">
                    {formatMoney(totalValue.toString())}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {receipt.movements.length > 0 && (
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
                {receipt.movements.map((m) => (
                  <tr key={m.id.toString()}>
                    <td className="px-4 py-3 font-medium text-gray-900">{m.item.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-gray-600">
                      {m.lot?.lotNumber ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-right text-green-700 font-medium">
                      +{formatQty(m.qtyDelta.toString())}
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
