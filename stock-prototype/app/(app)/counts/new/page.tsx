import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import CountForm from './count-form'

export const metadata = { title: 'New Stock Count — WIND CLINIC Stock' }

export default async function NewCountPage() {
  const session = await getSession()

  const [branches, categories] = await Promise.all([
    db.branch.findMany({
      where: {
        isActive: true,
        ...(session.user.role === 'STOCK_OFFICER' ? { id: session.user.branchId } : {}),
      },
      select: { id: true, name: true },
    }),
    db.itemCategory.findMany({ select: { id: true, name: true } }),
  ])

  return (
    <div className="max-w-xl space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/counts" className="text-gray-500 hover:text-gray-700">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">New Stock Count</h1>
          <p className="text-sm text-gray-500 mt-0.5">Snapshot current stock for counting</p>
        </div>
      </div>

      <CountForm
        branches={branches}
        categories={categories}
        defaultBranchId={session.user.role === 'STOCK_OFFICER' ? session.user.branchId : undefined}
      />
    </div>
  )
}
