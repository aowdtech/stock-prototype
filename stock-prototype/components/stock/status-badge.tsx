import { cn } from '@/lib/utils'
import type { StockStatus } from '@/lib/stock'

const STATUS_CONFIG: Record<StockStatus, { label: string; classes: string }> = {
  OK: { label: 'OK', classes: 'bg-green-50 text-green-700 border-green-200' },
  LOW: { label: 'Low', classes: 'bg-amber-50 text-amber-700 border-amber-200' },
  OUT: { label: 'Out', classes: 'bg-red-50 text-red-700 border-red-200' },
  EXPIRING: { label: 'Expiring', classes: 'bg-orange-50 text-orange-700 border-orange-200' },
  EXPIRED: { label: 'Expired', classes: 'bg-red-50 text-red-800 border-red-300' },
}

export function StatusBadge({ status }: { status: StockStatus }) {
  const config = STATUS_CONFIG[status]
  return (
    <span
      className={cn(
        'inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium',
        config.classes,
      )}
    >
      {config.label}
    </span>
  )
}
