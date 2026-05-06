import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import ReceiptForm from './receipt-form'

export const metadata = { title: 'New Goods Receipt — WIND CLINIC Stock' }

export default async function NewReceiptPage() {
  const session = await getSession()

  const [branches, suppliers, items] = await Promise.all([
    session.user.role === 'BRANCH_MANAGER'
      ? db.branch.findMany({ where: { isActive: true }, select: { id: true, name: true } })
      : db.branch.findMany({
          where: { id: session.user.branchId, isActive: true },
          select: { id: true, name: true },
        }),
    db.supplier.findMany({
      where: { isActive: true, deletedAt: null },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    db.item.findMany({
      where: { isActive: true, deletedAt: null },
      select: { id: true, name: true, sku: true },
      orderBy: { name: 'asc' },
    }),
  ])

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/movements/receipts" className="text-gray-500 hover:text-gray-700">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">New Goods Receipt</h1>
          <p className="text-sm text-gray-500 mt-0.5">Record received stock from supplier</p>
        </div>
      </div>

      <ReceiptForm
        branches={branches}
        suppliers={suppliers}
        items={items}
        defaultBranchId={session.user.role === 'STOCK_OFFICER' ? session.user.branchId : undefined}
      />
    </div>
  )
}
