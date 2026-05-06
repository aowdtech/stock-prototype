'use client'

import { useRouter } from 'next/navigation'
import { Building2 } from 'lucide-react'
import type { Session } from '@/lib/auth'

interface BranchSwitcherProps {
  session: Session
}

export function BranchSwitcher({ session }: BranchSwitcherProps) {
  const isManager = session.user.role === 'BRANCH_MANAGER'

  if (!isManager) {
    return (
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <Building2 className="h-3.5 w-3.5" />
        <span>{session.user.branchName}</span>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
      <Building2 className="h-3.5 w-3.5" />
      <span>{session.user.branchName}</span>
    </div>
  )
}
