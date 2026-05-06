import { cn } from '@/lib/utils'

type MovementType =
  | 'RECEIPT'
  | 'ISSUE'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'ADJUSTMENT_IN'
  | 'ADJUSTMENT_OUT'
  | 'COUNT_ADJUSTMENT'
  | 'RECALL_HOLD'

const TYPE_CONFIG: Record<MovementType, { label: string; classes: string; sign: string }> = {
  RECEIPT: { label: 'Receipt', classes: 'bg-blue-50 text-blue-700', sign: '+' },
  ISSUE: { label: 'Issue', classes: 'bg-slate-50 text-slate-700', sign: '-' },
  TRANSFER_OUT: { label: 'Transfer Out', classes: 'bg-purple-50 text-purple-700', sign: '-' },
  TRANSFER_IN: { label: 'Transfer In', classes: 'bg-purple-50 text-purple-700', sign: '+' },
  ADJUSTMENT_IN: { label: 'Adj +', classes: 'bg-teal-50 text-teal-700', sign: '+' },
  ADJUSTMENT_OUT: { label: 'Adj -', classes: 'bg-orange-50 text-orange-700', sign: '-' },
  COUNT_ADJUSTMENT: { label: 'Count Adj', classes: 'bg-teal-50 text-teal-700', sign: '±' },
  RECALL_HOLD: { label: 'Recall Hold', classes: 'bg-red-50 text-red-700', sign: '-' },
}

export function MovementTypeBadge({ type }: { type: MovementType }) {
  const config = TYPE_CONFIG[type] ?? { label: type, classes: 'bg-slate-50 text-slate-600', sign: '' }
  return (
    <span
      className={cn(
        'inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium',
        config.classes,
      )}
    >
      {config.label}
    </span>
  )
}

export function movementSign(type: MovementType): string {
  return TYPE_CONFIG[type]?.sign ?? ''
}
