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
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  label: string
  href: string
  icon: LucideIcon
  managerOnly?: boolean
}

export interface NavGroup {
  section: string
  managerOnly?: boolean
  items: NavItem[]
}

export const NAV_GROUPS: NavGroup[] = [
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
