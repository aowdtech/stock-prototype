import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { FileText, TrendingDown, Package, BookOpen } from 'lucide-react'
import { getSession } from '@/lib/auth'

export const metadata: Metadata = { title: 'Reports — WIND CLINIC Stock' }

export default async function ReportsPage() {
  const session = await getSession()
  if (session.user.role !== 'BRANCH_MANAGER') redirect('/dashboard')

  const reports = [
    {
      href: '/reports/accounting-export',
      icon: BookOpen,
      title: 'Accounting Export',
      description: 'Journal entries by period — import into PEAK Account or FlowAccount',
    },
    {
      href: '/reports/valuation',
      icon: Package,
      title: 'Stock Valuation',
      description: 'Current on-hand value at weighted average cost per branch',
    },
    {
      href: '/reports/slow-moving',
      icon: TrendingDown,
      title: 'Slow-Moving Items',
      description: 'Items with no movement in 60+ days — flag for review or clearance',
    },
    {
      href: '/reports/shrinkage',
      icon: FileText,
      title: 'Shrinkage',
      description: 'Damage, expired write-offs, and theft/loss by period',
    },
  ]

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-medium">Reports</h1>
        <p className="text-xs text-muted-foreground">Manager only</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {reports.map((r) => {
          const Icon = r.icon
          return (
            <Link
              key={r.href}
              href={r.href}
              className="rounded-md border p-4 hover:bg-accent/40 transition-colors flex gap-3"
            >
              <div className="shrink-0 mt-0.5">
                <Icon className="h-4 w-4 text-muted-foreground" />
              </div>
              <div>
                <p className="text-sm font-medium">{r.title}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{r.description}</p>
              </div>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
