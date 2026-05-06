import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { ACCOUNTS, ACCOUNT_NAMES } from './account-map'

export interface JournalLine {
  account: string
  accountName: string
  debit: Decimal
  credit: Decimal
}

export interface JournalEntry {
  date: Date
  reference: string
  docType: 'Receipt' | 'Issue' | 'Adjustment'
  description: string
  movementId: bigint
  branchId: string
  branchCode: string
  itemName: string
  lotNumber: string | null
  lines: JournalLine[]
}

export interface JournalSummary {
  receiptTotal: Decimal
  cogsTotal: Decimal
  adjustmentTotal: Decimal
  openingValue: Decimal
  closingLiveValue: Decimal
  receiptCount: number
  issueCount: number
  adjustmentCount: number
}

function line(account: string, debit: Decimal, credit: Decimal): JournalLine {
  return { account, accountName: ACCOUNT_NAMES[account as keyof typeof ACCOUNT_NAMES] ?? account, debit, credit }
}

export async function buildJournalEntries(input: {
  fromDate: Date
  toDate: Date
  branchId?: string
}): Promise<{ entries: JournalEntry[]; summary: JournalSummary }> {
  const { fromDate, toDate, branchId } = input

  // Fetch all POSTED movements in period (excluding transfers + recall hold)
  const movements = await db.stockMovement.findMany({
    where: {
      status: 'POSTED',
      occurredAt: { gte: fromDate, lte: toDate },
      type: { notIn: ['TRANSFER_OUT', 'TRANSFER_IN', 'RECALL_HOLD'] },
      ...(branchId ? { branchId } : {}),
    },
    include: {
      item: { select: { name: true } },
      branch: { select: { id: true, code: true, name: true } },
      lot: { select: { lotNumber: true } },
      goodsReceipt: {
        select: {
          docNumber: true,
          isVatIncluded: true,
          vatRate: true,
          supplier: { select: { name: true } },
        },
      },
      stockIssue: {
        select: {
          docNumber: true,
          reason: true,
        },
      },
      adjustment: {
        select: {
          docNumber: true,
          reason: true,
        },
      },
    },
    orderBy: { occurredAt: 'asc' },
  })

  const entries: JournalEntry[] = []

  for (const m of movements) {
    const totalCost = new Decimal(m.totalCost.toString()).abs()

    // ─── RECEIPT ────────────────────────────────────────────────
    if (m.type === 'RECEIPT' && m.goodsReceipt) {
      const gr = m.goodsReceipt
      const vatRate = new Decimal(gr.vatRate.toString()).div(100)
      let netAmount: Decimal
      let vatAmount: Decimal
      let apAmount: Decimal

      if (gr.isVatIncluded) {
        netAmount = totalCost.div(new Decimal(1).plus(vatRate)).toDecimalPlaces(2)
        vatAmount = totalCost.minus(netAmount).toDecimalPlaces(2)
        apAmount = totalCost
      } else {
        netAmount = totalCost
        vatAmount = totalCost.times(vatRate).toDecimalPlaces(2)
        apAmount = netAmount.plus(vatAmount)
      }

      const entryLines: JournalLine[] = [
        line(ACCOUNTS.INVENTORY, netAmount, new Decimal(0)),
        line(ACCOUNTS.VAT_RECEIVABLE, vatAmount, new Decimal(0)),
        line(ACCOUNTS.ACCOUNTS_PAYABLE, new Decimal(0), apAmount),
      ]

      entries.push({
        date: m.occurredAt,
        reference: gr.docNumber,
        docType: 'Receipt',
        description: `Receive from ${gr.supplier.name}`,
        movementId: m.id,
        branchId: m.branchId,
        branchCode: m.branch.code,
        itemName: m.item.name,
        lotNumber: m.lot?.lotNumber ?? null,
        lines: entryLines,
      })
    }

    // ─── ISSUE ──────────────────────────────────────────────────
    else if ((m.type === 'ISSUE') && m.stockIssue) {
      const si = m.stockIssue
      let debitAccount: string
      let description: string

      switch (si.reason) {
        case 'USED_IN_TREATMENT':
          debitAccount = ACCOUNTS.COGS
          description = 'Used in treatment'
          break
        case 'INTERNAL_USE':
          debitAccount = ACCOUNTS.COGS
          description = 'Internal use'
          break
        case 'SAMPLE':
          debitAccount = ACCOUNTS.COGS
          description = 'Sample'
          break
        case 'DAMAGED':
          debitAccount = ACCOUNTS.LOSS_DAMAGE
          description = 'Damaged goods write-off'
          break
        case 'EXPIRED':
          debitAccount = ACCOUNTS.LOSS_EXPIRED
          description = 'Expired goods write-off'
          break
        default:
          debitAccount = ACCOUNTS.OTHER_ADJUSTMENT
          description = 'Stock issue — other'
      }

      entries.push({
        date: m.occurredAt,
        reference: si.docNumber,
        docType: 'Issue',
        description,
        movementId: m.id,
        branchId: m.branchId,
        branchCode: m.branch.code,
        itemName: m.item.name,
        lotNumber: m.lot?.lotNumber ?? null,
        lines: [
          line(debitAccount, totalCost, new Decimal(0)),
          line(ACCOUNTS.INVENTORY, new Decimal(0), totalCost),
        ],
      })
    }

    // ─── ADJUSTMENT_IN ──────────────────────────────────────────
    else if (m.type === 'ADJUSTMENT_IN' && m.adjustment) {
      const adj = m.adjustment
      let debitAccount: string
      let creditAccount: string
      let description: string

      if (adj.reason === 'COUNT_VARIANCE') {
        // positive variance: inventory goes up
        debitAccount = ACCOUNTS.INVENTORY
        creditAccount = ACCOUNTS.COUNT_VARIANCE
        description = 'Count variance — surplus'
      } else if (adj.reason === 'SYSTEM_CORRECTION' || adj.reason === 'OTHER') {
        debitAccount = ACCOUNTS.INVENTORY
        creditAccount = ACCOUNTS.OTHER_ADJUSTMENT
        description = `Adjustment in — ${adj.reason.toLowerCase().replace('_', ' ')}`
      } else {
        debitAccount = ACCOUNTS.INVENTORY
        creditAccount = ACCOUNTS.OTHER_ADJUSTMENT
        description = `Adjustment in — ${adj.reason.toLowerCase().replace('_', ' ')}`
      }

      entries.push({
        date: m.occurredAt,
        reference: adj.docNumber,
        docType: 'Adjustment',
        description,
        movementId: m.id,
        branchId: m.branchId,
        branchCode: m.branch.code,
        itemName: m.item.name,
        lotNumber: m.lot?.lotNumber ?? null,
        lines: [
          line(debitAccount, totalCost, new Decimal(0)),
          line(creditAccount, new Decimal(0), totalCost),
        ],
      })
    }

    // ─── ADJUSTMENT_OUT ─────────────────────────────────────────
    else if (m.type === 'ADJUSTMENT_OUT' && m.adjustment) {
      const adj = m.adjustment
      let debitAccount: string
      let description: string

      switch (adj.reason) {
        case 'COUNT_VARIANCE':
          debitAccount = ACCOUNTS.COUNT_VARIANCE
          description = 'Count variance — deficit'
          break
        case 'DAMAGE':
          debitAccount = ACCOUNTS.LOSS_DAMAGE
          description = 'Adjustment — damage write-off'
          break
        case 'EXPIRED_WRITE_OFF':
          debitAccount = ACCOUNTS.LOSS_EXPIRED
          description = 'Adjustment — expired write-off'
          break
        case 'THEFT_LOSS':
          debitAccount = ACCOUNTS.LOSS_THEFT
          description = 'Adjustment — theft/loss'
          break
        default:
          debitAccount = ACCOUNTS.OTHER_ADJUSTMENT
          description = `Adjustment out — ${adj.reason.toLowerCase().replace('_', ' ')}`
      }

      entries.push({
        date: m.occurredAt,
        reference: adj.docNumber,
        docType: 'Adjustment',
        description,
        movementId: m.id,
        branchId: m.branchId,
        branchCode: m.branch.code,
        itemName: m.item.name,
        lotNumber: m.lot?.lotNumber ?? null,
        lines: [
          line(debitAccount, totalCost, new Decimal(0)),
          line(ACCOUNTS.INVENTORY, new Decimal(0), totalCost),
        ],
      })
    }

    // ─── COUNT_ADJUSTMENT ───────────────────────────────────────
    else if (m.type === 'COUNT_ADJUSTMENT' && m.adjustment) {
      const adj = m.adjustment
      const qtyDelta = new Decimal(m.qtyDelta.toString())
      const isPositive = qtyDelta.gt(0)

      const [debitAccount, creditAccount, description] = isPositive
        ? [ACCOUNTS.INVENTORY, ACCOUNTS.COUNT_VARIANCE, 'Count adjustment — surplus']
        : [ACCOUNTS.COUNT_VARIANCE, ACCOUNTS.INVENTORY, 'Count adjustment — deficit']

      entries.push({
        date: m.occurredAt,
        reference: adj.docNumber,
        docType: 'Adjustment',
        description,
        movementId: m.id,
        branchId: m.branchId,
        branchCode: m.branch.code,
        itemName: m.item.name,
        lotNumber: m.lot?.lotNumber ?? null,
        lines: [
          line(debitAccount, totalCost, new Decimal(0)),
          line(creditAccount, new Decimal(0), totalCost),
        ],
      })
    }
  }

  // ─── SUMMARY ────────────────────────────────────────────────────────────────
  let receiptTotal = new Decimal(0)
  let cogsTotal = new Decimal(0)
  let adjustmentTotal = new Decimal(0) // net (positive = inventory gain)
  let receiptCount = 0
  const issueDocNums = new Set<string>()
  const adjDocNums = new Set<string>()

  for (const entry of entries) {
    const inventoryDebit = entry.lines
      .filter((l) => l.account === ACCOUNTS.INVENTORY)
      .reduce((s, l) => s.plus(l.debit), new Decimal(0))
    const inventoryCredit = entry.lines
      .filter((l) => l.account === ACCOUNTS.INVENTORY)
      .reduce((s, l) => s.plus(l.credit), new Decimal(0))

    if (entry.docType === 'Receipt') {
      receiptTotal = receiptTotal.plus(inventoryDebit)
      receiptCount++
    } else if (entry.docType === 'Issue') {
      cogsTotal = cogsTotal.plus(inventoryCredit)
      issueDocNums.add(entry.reference)
    } else if (entry.docType === 'Adjustment') {
      adjustmentTotal = adjustmentTotal.plus(inventoryDebit).minus(inventoryCredit)
      adjDocNums.add(entry.reference)
    }
  }

  // Opening value: replay all inventory movements before fromDate using qtyDelta sign
  const priorMovementsRaw = await db.stockMovement.findMany({
    where: {
      status: 'POSTED',
      occurredAt: { lt: fromDate },
      type: { notIn: ['TRANSFER_OUT', 'TRANSFER_IN', 'RECALL_HOLD'] },
      ...(branchId ? { branchId } : {}),
    },
    select: { qtyDelta: true, totalCost: true },
  })

  let openingValue = new Decimal(0)
  for (const m of priorMovementsRaw) {
    const delta = new Decimal(m.qtyDelta.toString())
    const cost = new Decimal(m.totalCost.toString()).abs()
    // qtyDelta positive = inventory increase, negative = decrease
    if (delta.gt(0)) {
      openingValue = openingValue.plus(cost)
    } else {
      openingValue = openingValue.minus(cost)
    }
  }
  if (openingValue.lt(0)) openingValue = new Decimal(0)

  // Live closing value: current StockOnHand
  const liveStock = await db.stockOnHand.findMany({
    where: {
      ...(branchId ? { branchId } : {}),
    },
    select: { qtyOnHand: true, averageCost: true },
  })

  let closingLiveValue = new Decimal(0)
  for (const s of liveStock) {
    const qty = new Decimal(s.qtyOnHand.toString())
    const cost = new Decimal(s.averageCost.toString())
    if (qty.gt(0)) closingLiveValue = closingLiveValue.plus(qty.times(cost))
  }

  return {
    entries,
    summary: {
      receiptTotal,
      cogsTotal,
      adjustmentTotal,
      openingValue,
      closingLiveValue,
      receiptCount,
      issueCount: issueDocNums.size,
      adjustmentCount: adjDocNums.size,
    },
  }
}

