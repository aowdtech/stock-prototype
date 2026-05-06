'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useState, useEffect } from 'react'
import {
  LayoutDashboard,
  Package,
  Package2,
  Barcode,
  Clock,
  Activity,
  PackagePlus,
  PackageMinus,
  ArrowRightLeft,
  Scale,
  ClipboardList,
  AlertTriangle,
  ShoppingCart,
  ShieldAlert,
  FileText,
  BookOpen,
  TrendingDown,
  CheckCircle2,
  Settings,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Building2,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Session } from '@/lib/auth'

interface NavItem {
  label: string
  href: string
  icon: LucideIcon
  managerOnly?: boolean
}

interface NavGroup {
  section: string
  managerOnly?: boolean
  items: NavItem[]
}

const NAV_GROUPS: NavGroup[] = [
  {
    section: 'MAIN',
    items: [
      { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
      { label: 'Stock', href: '/inventory/stock', icon: Package },
      { label: 'Items', href: '/inventory/items', icon: Package2 },
      { label: 'Lots & Expiry', href: '/inventory/lots', icon: Barcode },
      { label: 'Aging', href: '/inventory/aging', icon: Clock, managerOnly: true },
    ],
  },
  {
    section: 'MOVEMENTS',
    items: [
      { label: 'All Movements', href: '/movements', icon: Activity },
      { label: 'Goods Receipt', href: '/movements/receipts', icon: PackagePlus },
      { label: 'Stock Issue', href: '/movements/issues', icon: PackageMinus },
      { label: 'Transfers', href: '/movements/transfers', icon: ArrowRightLeft },
      { label: 'Adjustments', href: '/movements/adjustments', icon: Scale },
    ],
  },
  {
    section: 'OPERATIONS',
    items: [
      { label: 'Stock Count', href: '/counts', icon: ClipboardList },
      { label: 'Alerts', href: '/alerts', icon: AlertTriangle },
      { label: 'PO Suggestions', href: '/alerts/po-suggestions', icon: ShoppingCart },
      { label: 'Recall', href: '/recall', icon: ShieldAlert },
    ],
  },
  {
    section: 'REPORTS',
    managerOnly: true,
    items: [
      { label: 'Reports', href: '/reports', icon: FileText },
      { label: 'Accounting Export', href: '/reports/accounting-export', icon: BookOpen, managerOnly: true },
      { label: 'Valuation', href: '/reports/valuation', icon: Package, managerOnly: true },
      { label: 'Slow-Moving', href: '/reports/slow-moving', icon: TrendingDown, managerOnly: true },
      { label: 'Shrinkage', href: '/reports/shrinkage', icon: Scale, managerOnly: true },
    ],
  },
  {
    section: 'MANAGER',
    managerOnly: true,
    items: [
      { label: 'Approvals', href: '/approvals', icon: CheckCircle2 },
      { label: 'Settings', href: '/settings', icon: Settings },
    ],
  },
]

interface SidebarProps {
  session: Session
}

export function Sidebar({ session }: SidebarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const [collapsed, setCollapsed] = useState(false)
  const isManager = session.user.role === 'BRANCH_MANAGER'

  useEffect(() => {
    const stored = localStorage.getItem('wind:sidebar:collapsed')
    if (stored === 'true') setCollapsed(true)
  }, [])

  function toggleCollapsed() {
    const next = !collapsed
    setCollapsed(next)
    localStorage.setItem('wind:sidebar:collapsed', String(next))
  }

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' })
    router.push('/login')
    router.refresh()
  }

  function isActive(href: string) {
    if (href === '/dashboard') return pathname === '/dashboard'
    return pathname.startsWith(href)
  }

  return (
    <aside
      className={cn(
        'relative flex flex-col border-r transition-all duration-200 shrink-0',
        'bg-[hsl(var(--sidebar-bg))]',
        collapsed ? 'w-10' : 'w-[220px]',
      )}
    >
      {/* Brand */}
      <div className="flex h-10 items-center border-b px-2.5 gap-2 shrink-0">
        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-primary text-primary-foreground text-[11px] font-medium">
          W
        </div>
        {!collapsed && (
          <span className="text-sm font-medium tracking-tight truncate">WIND Stock</span>
        )}
        <button
          onClick={toggleCollapsed}
          className="ml-auto text-muted-foreground hover:text-foreground transition-colors"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? (
            <ChevronRight className="h-3.5 w-3.5" />
          ) : (
            <ChevronLeft className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-2 px-1.5 space-y-3">
        {NAV_GROUPS.map((group) => {
          if (group.managerOnly && !isManager) return null
          const items = group.items.filter((item) => !item.managerOnly || isManager)
          if (items.length === 0) return null

          return (
            <div key={group.section}>
              {!collapsed && (
                <div className="px-1.5 mb-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  {group.section}
                </div>
              )}
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon
                  const active = isActive(item.href)
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      title={collapsed ? item.label : undefined}
                      className={cn(
                        'flex items-center gap-2 rounded px-1.5 py-1.5 text-xs transition-colors',
                        active
                          ? 'bg-accent text-accent-foreground font-medium'
                          : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                      )}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </Link>
                  )
                })}
              </div>
            </div>
          )
        })}
      </nav>

      {/* Footer */}
      <div className="border-t px-2 py-2 shrink-0">
        {!collapsed ? (
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 px-1">
              <Building2 className="h-3 w-3 text-muted-foreground shrink-0" />
              <span className="text-[10px] text-muted-foreground truncate">
                {session.user.branchName}
              </span>
            </div>
            <div className="flex items-center justify-between px-1">
              <div className="min-w-0">
                <div className="text-[11px] font-medium truncate">{session.user.fullName}</div>
                <div className="text-[10px] text-muted-foreground">
                  {isManager ? 'Branch Manager' : 'Stock Officer'}
                </div>
              </div>
              <button
                onClick={handleLogout}
                title="Logout"
                className="ml-1 shrink-0 text-muted-foreground hover:text-destructive transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={handleLogout}
            title="Logout"
            className="flex w-full items-center justify-center text-muted-foreground hover:text-destructive transition-colors py-1"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </aside>
  )
}
