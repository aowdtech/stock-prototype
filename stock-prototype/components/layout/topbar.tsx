'use client'

import { useState, useEffect } from 'react'
import { formatInTimeZone } from 'date-fns-tz'
import { Bell } from 'lucide-react'
import { BranchSwitcher } from './branch-switcher'
import { MobileNav } from './mobile-nav'
import type { Session } from '@/lib/auth'

interface TopbarProps {
  session: Session
}

export function Topbar({ session }: TopbarProps) {
  const [time, setTime] = useState('')

  useEffect(() => {
    function tick() {
      setTime(formatInTimeZone(new Date(), 'Asia/Bangkok', 'EEE d MMM HH:mm'))
    }
    tick()
    const interval = setInterval(tick, 60_000)
    return () => clearInterval(interval)
  }, [])

  return (
    <header className="flex h-10 shrink-0 items-center border-b bg-background px-4 gap-3">
      <MobileNav session={session} />
      <BranchSwitcher session={session} />

      <div className="flex-1" />

      {time && (
        <span className="text-[11px] text-muted-foreground tabular-nums hidden sm:block">
          {time}
        </span>
      )}

      <button
        className="relative text-muted-foreground hover:text-foreground transition-colors"
        title="Alerts"
        aria-label="View alerts"
      >
        <Bell className="h-4 w-4" />
      </button>
    </header>
  )
}
