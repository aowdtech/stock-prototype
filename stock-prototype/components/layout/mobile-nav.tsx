'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Menu, LogOut, Building2 } from 'lucide-react'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import type { Session } from '@/lib/auth'
import { NAV_GROUPS } from './nav-items'

interface Props {
  session: Session
}

export function MobileNav({ session }: Props) {
  const pathname = usePathname()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const isManager = session.user.role === 'BRANCH_MANAGER'

  function isActive(href: string) {
    if (href === '/dashboard') return pathname === '/dashboard'
    return pathname.startsWith(href)
  }

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' })
    router.push('/login')
    router.refresh()
  }

  function handleNavClick() {
    setOpen(false)
  }

  return (
    <>
      <button
        className="md:hidden text-muted-foreground hover:text-foreground transition-colors"
        onClick={() => setOpen(true)}
        aria-label="Open menu"
      >
        <Menu className="h-5 w-5" />
      </button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="p-0 w-[260px] flex flex-col bg-[hsl(var(--sidebar-bg))]">
          <SheetTitle className="sr-only">Navigation</SheetTitle>

          {/* Brand */}
          <div className="flex h-10 items-center border-b px-3 gap-2 shrink-0">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-primary text-primary-foreground text-[11px] font-medium">
              W
            </div>
            <span className="text-sm font-medium tracking-tight">WIND Stock</span>
          </div>

          {/* Nav */}
          <nav className="flex-1 overflow-y-auto py-2 px-1.5 space-y-3">
            {NAV_GROUPS.map((group) => {
              if (group.managerOnly && !isManager) return null
              const items = group.items.filter((item) => !item.managerOnly || isManager)
              if (items.length === 0) return null

              return (
                <div key={group.section}>
                  <div className="px-1.5 mb-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    {group.section}
                  </div>
                  <div className="space-y-0.5">
                    {items.map((item) => {
                      const Icon = item.icon
                      const active = isActive(item.href)
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={handleNavClick}
                          className={cn(
                            'flex items-center gap-2 rounded px-1.5 py-2 text-xs transition-colors',
                            active
                              ? 'bg-accent text-accent-foreground font-medium'
                              : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                          )}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <span>{item.label}</span>
                        </Link>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </nav>

          {/* Footer */}
          <div className="border-t px-3 py-3 shrink-0 space-y-1">
            <div className="flex items-center gap-1.5">
              <Building2 className="h-3 w-3 text-muted-foreground shrink-0" />
              <span className="text-[10px] text-muted-foreground truncate">{session.user.branchName}</span>
            </div>
            <div className="flex items-center justify-between">
              <div className="min-w-0">
                <div className="text-[11px] font-medium truncate">{session.user.fullName}</div>
                <div className="text-[10px] text-muted-foreground">
                  {isManager ? 'Branch Manager' : 'Stock Officer'}
                </div>
              </div>
              <button
                onClick={handleLogout}
                title="Logout"
                className="ml-2 shrink-0 text-muted-foreground hover:text-destructive transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
