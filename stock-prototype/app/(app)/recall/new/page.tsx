import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { RecallForm } from './recall-form'

export const metadata: Metadata = { title: 'New Recall — WIND CLINIC Stock' }

export default async function NewRecallPage() {
  const session = await getSession()
  if (session.user.role !== 'BRANCH_MANAGER') redirect('/recall')

  const items = await db.item.findMany({
    where: { isActive: true, deletedAt: null },
    select: { id: true, sku: true, name: true },
    orderBy: { name: 'asc' },
  })

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <Link
          href="/recall"
          className="text-muted-foreground hover:text-foreground transition-colors"
        >
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-lg font-medium">Initiate Recall</h1>
          <p className="text-xs text-muted-foreground">Manager only · All affected lots will be quarantined immediately</p>
        </div>
      </div>
      <RecallForm items={items} />
    </div>
  )
}
