import type { Metadata } from 'next'
import { getSession } from '@/lib/auth'

export const metadata: Metadata = { title: 'Dashboard' }

export default async function DashboardPage() {
  const session = await getSession()

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-medium">Dashboard</h1>
        <p className="text-xs text-muted-foreground">
          Welcome back, {session.user.fullName}
        </p>
      </div>

      <div className="rounded-lg border border-dashed p-8 text-center">
        <p className="text-sm text-muted-foreground">Phase 1 — shell ready</p>
        <p className="text-xs text-muted-foreground mt-1">
          KPIs and live data coming in Phase 2
        </p>
      </div>
    </div>
  )
}
