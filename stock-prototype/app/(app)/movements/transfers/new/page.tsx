import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import TransferForm from './transfer-form'

export const metadata = { title: 'New Transfer — WIND CLINIC Stock' }

export default async function NewTransferPage() {
  const session = await getSession()

  const [branches, items, lots] = await Promise.all([
    db.branch.findMany({
      where: { isActive: true },
      select: { id: true, name: true },
    }),
    db.item.findMany({
      where: { isActive: true, deletedAt: null },
      select: { id: true, name: true, sku: true },
      orderBy: { name: 'asc' },
    }),
    db.lot.findMany({
      where: {
        status: 'AVAILABLE',
        stockOnHand: { some: { qtyOnHand: { gt: 0 } } },
      },
      select: {
        id: true,
        lotNumber: true,
        itemId: true,
        expiryDate: true,
      },
      orderBy: { expiryDate: 'asc' },
    }),
  ])

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/movements/transfers" className="text-gray-500 hover:text-gray-700">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">New Transfer</h1>
          <p className="text-sm text-gray-500 mt-0.5">Transfer stock between branches</p>
        </div>
      </div>

      <TransferForm
        branches={branches}
        items={items}
        lots={lots.map((l) => ({
          id: l.id,
          lotNumber: l.lotNumber,
          itemId: l.itemId,
          expiryDate: l.expiryDate.toISOString(),
        }))}
        defaultSourceBranchId={
          session.user.role === 'STOCK_OFFICER' ? session.user.branchId : undefined
        }
      />
    </div>
  )
}
