import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import AdjustmentForm from './adjustment-form'

export const metadata = { title: 'New Adjustment — WIND CLINIC Stock' }

export default async function NewAdjustmentPage() {
  const session = await getSession()

  const [branches, items, lots] = await Promise.all([
    db.branch.findMany({
      where: {
        isActive: true,
        ...(session.user.role === 'STOCK_OFFICER' ? { id: session.user.branchId } : {}),
      },
      select: { id: true, name: true },
    }),
    db.item.findMany({
      where: { isActive: true, deletedAt: null },
      select: { id: true, name: true, sku: true },
      orderBy: { name: 'asc' },
    }),
    db.lot.findMany({
      where: { status: 'AVAILABLE' },
      select: { id: true, lotNumber: true, itemId: true, expiryDate: true },
      orderBy: { expiryDate: 'asc' },
    }),
  ])

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/movements/adjustments" className="text-gray-500 hover:text-gray-700">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">New Adjustment</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Adjustments always require manager approval
          </p>
        </div>
      </div>

      <AdjustmentForm
        branches={branches}
        items={items}
        lots={lots.map((l) => ({
          id: l.id,
          lotNumber: l.lotNumber,
          itemId: l.itemId,
          expiryDate: l.expiryDate.toISOString(),
        }))}
        defaultBranchId={session.user.role === 'STOCK_OFFICER' ? session.user.branchId : undefined}
      />
    </div>
  )
}
