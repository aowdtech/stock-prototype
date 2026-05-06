import Link from 'next/link'
import { Plus } from 'lucide-react'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { formatDate, formatMoney } from '@/lib/format'
import Decimal from 'decimal.js'

export const metadata = { title: 'Goods Receipts — WIND CLINIC Stock' }

interface Props {
  searchParams: Promise<{ page?: string; q?: string; branchId?: string }>
}

export default async function ReceiptsPage({ searchParams }: Props) {
  const session = await getSession()
  const sp = await searchParams
  const page = Math.max(1, parseInt(sp.page ?? '1'))
  const pageSize = 25
  const q = sp.q ?? undefined
  const branchId =
    session.user.role === 'STOCK_OFFICER'
      ? session.user.branchId
      : sp.branchId ?? undefined

  const canViewCost = session.user.role === 'BRANCH_MANAGER'

  const where = {
    ...(branchId ? { branchId } : {}),
    ...(q
      ? {
          OR: [
            { docNumber: { contains: q } },
            { invoiceNumber: { contains: q } },
            { poReference: { contains: q } },
          ],
        }
      : {}),
  }

  const [receipts, total, branches] = await Promise.all([
    db.goodsReceipt.findMany({
      where,
      include: {
        branch: { select: { id: true, name: true } },
        supplier: { select: { id: true, name: true } },
        lines: { select: { qty: true, lineTotal: true } },
      },
      orderBy: { receivedDate: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.goodsReceipt.count({ where }),
    session.user.role === 'BRANCH_MANAGER'
      ? db.branch.findMany({ where: { isActive: true }, select: { id: true, name: true } })
      : Promise.resolve([]),
  ])

  const totalPages = Math.ceil(total / pageSize)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Goods Receipts</h1>
          <p className="text-sm text-gray-500 mt-0.5">{total} receipts</p>
        </div>
        <Link href="/movements/receipts/new">
          <Button>
            <Plus className="h-4 w-4 mr-2" />
            New Receipt
          </Button>
        </Link>
      </div>

      <form method="get" className="flex gap-2 flex-wrap">
        <input
          type="text"
          name="q"
          defaultValue={q}
          placeholder="Search doc number, invoice..."
          className="h-9 rounded-md border border-gray-200 px-3 text-sm w-64 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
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
        {(q || branchId) && (
          <Link href="/movements/receipts">
            <Button variant="ghost" size="sm" className="h-9">
              Clear
            </Button>
          </Link>
        )}
      </form>

      {receipts.length === 0 ? (
        <div className="text-center py-12 text-gray-500">
          <p className="text-sm">No receipts found.</p>
          <Link href="/movements/receipts/new" className="mt-2 inline-block">
            <Button size="sm" className="mt-2">
              <Plus className="h-4 w-4 mr-1" />
              Create first receipt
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
                <th className="text-left px-4 py-3 font-medium text-gray-700">Supplier</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Date</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Lines</th>
                {canViewCost && (
                  <th className="text-right px-4 py-3 font-medium text-gray-700">Total</th>
                )}
                <th className="text-left px-4 py-3 font-medium text-gray-700">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {receipts.map((r) => {
                const totalValue = r.lines.reduce(
                  (sum, l) => sum.plus(new Decimal(l.lineTotal.toString())),
                  new Decimal(0),
                )
                return (
                  <tr key={r.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-blue-600">
                      {r.docNumber}
                    </td>
                    <td className="px-4 py-3 text-gray-900">{r.branch.name}</td>
                    <td className="px-4 py-3 text-gray-600">{r.supplier.name}</td>
                    <td className="px-4 py-3 text-gray-600">{formatDate(r.receivedDate)}</td>
                    <td className="px-4 py-3 text-gray-600">{r.lines.length}</td>
                    {canViewCost && (
                      <td className="px-4 py-3 text-right font-medium text-gray-900">
                        {formatMoney(totalValue.toString())}
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <Badge variant="outline" className="text-green-700 border-green-200 bg-green-50">
                        {r.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/movements/receipts/${r.id}`}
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
            <Link href={`?page=${page - 1}${q ? `&q=${q}` : ''}${branchId ? `&branchId=${branchId}` : ''}`}>
              <Button variant="outline" size="sm">
                Previous
              </Button>
            </Link>
          )}
          <span className="text-sm text-gray-500 self-center">
            Page {page} of {totalPages}
          </span>
          {page < totalPages && (
            <Link href={`?page=${page + 1}${q ? `&q=${q}` : ''}${branchId ? `&branchId=${branchId}` : ''}`}>
              <Button variant="outline" size="sm">
                Next
              </Button>
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
