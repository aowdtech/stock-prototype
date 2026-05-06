export const ACCOUNTS = {
  INVENTORY: '1130',
  VAT_RECEIVABLE: '1131',
  ACCOUNTS_PAYABLE: '2110',
  COGS: '5110',
  LOSS_DAMAGE: '5210',
  LOSS_EXPIRED: '5220',
  LOSS_THEFT: '5230',
  COUNT_VARIANCE: '5240',
  OTHER_ADJUSTMENT: '5290',
} as const

export type AccountCode = (typeof ACCOUNTS)[keyof typeof ACCOUNTS]

export const ACCOUNT_NAMES: Record<AccountCode, string> = {
  '1130': 'Inventory',
  '1131': 'VAT Receivable',
  '2110': 'Accounts Payable',
  '5110': 'Cost of Goods Sold',
  '5210': 'Inventory Loss — Damage',
  '5220': 'Inventory Loss — Expired',
  '5230': 'Inventory Loss — Theft',
  '5240': 'Inventory Variance — Count',
  '5290': 'Inventory Adjustment — Other',
}
