import { formatInTimeZone } from 'date-fns-tz'
import Decimal from 'decimal.js'

const BANGKOK_TZ = 'Asia/Bangkok'

export function formatMoney(value: string | number | Decimal, currency = 'THB'): string {
  const num = typeof value === 'string' ? parseFloat(value) : Number(value)
  if (currency === 'THB') {
    return `฿${num.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  }
  return num.toLocaleString('en-US', { style: 'currency', currency })
}

export function formatQty(value: string | number | Decimal, uom?: string): string {
  const num = typeof value === 'string' ? parseFloat(value) : Number(value)
  const formatted = num.toLocaleString('en-US', {
    maximumFractionDigits: 4,
    minimumFractionDigits: 0,
  })
  return uom ? `${formatted} ${uom.toLowerCase()}` : formatted
}

export function formatDate(value: Date | string, fmt = 'yyyy-MM-dd'): string {
  const d = typeof value === 'string' ? new Date(value) : value
  return formatInTimeZone(d, BANGKOK_TZ, fmt)
}

export function formatDateTime(value: Date | string): string {
  return formatDate(value, 'yyyy-MM-dd HH:mm')
}

export function formatDateRelative(value: Date | string): string {
  const d = typeof value === 'string' ? new Date(value) : value
  const now = new Date()
  const diffMs = d.getTime() - now.getTime()
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24))
  if (diffDays === 0) return 'today'
  if (diffDays < 0) return `${Math.abs(diffDays)}d ago`
  return `in ${diffDays}d`
}

export function formatRelativeDate(value: Date | string): { date: string; relative: string } {
  return {
    date: formatDate(value),
    relative: formatDateRelative(value),
  }
}
