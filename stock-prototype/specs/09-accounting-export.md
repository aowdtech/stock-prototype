# 09 — Accounting Export

## Purpose

WIND CLINIC's accountants use a separate system (PEAK Account, FlowAccount, or similar Thai SME accounting software). This module is **not** an accounting system — it produces a **read-only projection** of stock movements as journal entries, so the accountant can post them in their own system.

The Accounting Export view is the only place in the prototype where stock value is presented as accounting numbers (debit/credit). Everywhere else uses operational language (qty, cost, value).

This spec defines: account mapping, period close logic, CSV format, and the on-screen view.

## Principle

Stock movements never write to a general ledger. The Accounting Export reads `StockMovement` rows for a period and projects them into journal entries. The mapping is deterministic — same movements always produce the same entries.

## Chart of Accounts (Thai SME convention)

Account codes follow standard Thai chart of accounts. Codes here are typical defaults; the real accountant may have different codes — those are configured in `lib/accounting/account-map.ts` (constant in prototype).

| Code | Name (EN) | Name (TH) | Type |
|---|---|---|---|
| `1130` | Inventory | สินค้าคงเหลือ | Asset |
| `1131` | VAT Receivable (input VAT) | ภาษีซื้อ | Asset |
| `2110` | Accounts Payable | เจ้าหนี้การค้า | Liability |
| `5110` | Cost of Goods Sold | ต้นทุนขาย | Expense |
| `5210` | Inventory Loss — Damage | ขาดทุนจากสินค้าเสียหาย | Expense |
| `5220` | Inventory Loss — Expired | ขาดทุนจากสินค้าหมดอายุ | Expense |
| `5230` | Inventory Loss — Theft | ขาดทุนจากสินค้าสูญหาย | Expense |
| `5240` | Inventory Variance — Count | ขาดทุน/กำไรจากการตรวจนับ | Expense (or Income if positive) |
| `5290` | Inventory Adjustment — Other | ปรับปรุงสินค้าคงเหลือ - อื่นๆ | Expense |

Stored as a constant:

```ts
// lib/accounting/account-map.ts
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
} as const;
```

## Movement → Journal Entry Mapping

Every posted `StockMovement` projects to exactly one journal entry (with possibly multiple lines). The mapping is by movement type and source-document context.

### RECEIPT (from Goods Receipt)

```
Dr. Inventory                       (line.qty × line.unitCost)
Dr. VAT Receivable                  (line total × vatRate, if vat applicable)
   Cr. Accounts Payable             (gross total)
```

If `isVatIncluded = true` on the receipt:
- Net = `gross / (1 + vatRate)`
- VAT = `gross - net`
- Inventory debit = `net`

If `isVatIncluded = false`:
- Net = `gross`
- VAT = `gross × vatRate`
- AP credit = `net + VAT`
- Inventory debit = `net`

For the prototype, default `isVatIncluded = true` and `vatRate = 0.07`.

### ISSUE (from Stock Issue)

Mapping depends on `IssueReason`:

| Reason | Debit | Credit |
|---|---|---|
| `USED_IN_TREATMENT` | COGS (5110) | Inventory |
| `INTERNAL_USE` | COGS (5110) | Inventory |
| `DAMAGED` | Inventory Loss — Damage (5210) | Inventory |
| `EXPIRED` | Inventory Loss — Expired (5220) | Inventory |
| `SAMPLE` | COGS (5110) (or marketing expense — out of scope to split) | Inventory |
| `OTHER` | Other Adjustment (5290) | Inventory |

Each line at `line.qty × line.unitCost` (which is the movement's `unitCost = averageCost` at issue time).

### TRANSFER_OUT and TRANSFER_IN

**No journal impact.** Inter-branch transfers don't move money, just product. Both legs net to zero.

The Accounting Export view excludes transfers from the journal-entry table but includes a separate "Transfers (informational only)" section showing branch-to-branch movement summary.

> **Edge case — branch-as-cost-center:** Some clinics treat each branch as its own cost center. In that model, transfers do create entries (Dr Inventory-Branch-A, Cr Inventory-Branch-B). The prototype assumes single inventory account. Revisit if real accountant requires branch sub-accounts.

### ADJUSTMENT_IN / ADJUSTMENT_OUT

Mapping depends on `AdjustmentReason`:

| Reason | qtyDelta sign | Entry |
|---|---|---|
| `COUNT_VARIANCE` (positive) | + | Dr Inventory · Cr Count Variance (5240) |
| `COUNT_VARIANCE` (negative) | − | Dr Count Variance (5240) · Cr Inventory |
| `DAMAGE` | − | Dr Loss—Damage (5210) · Cr Inventory |
| `EXPIRED_WRITE_OFF` | − | Dr Loss—Expired (5220) · Cr Inventory |
| `THEFT_LOSS` | − | Dr Loss—Theft (5230) · Cr Inventory |
| `SYSTEM_CORRECTION` (any sign) | ± | Dr/Cr Other Adjustment (5290) opposite Inventory |
| `OTHER` | ± | Dr/Cr Other Adjustment (5290) opposite Inventory |

### COUNT_ADJUSTMENT

Always linked through an Adjustment with reason `COUNT_VARIANCE`. Treated as above.

### RECALL_HOLD

No journal impact at the hold step (stock is still owned, just quarantined). When the recall is resolved by writing off the held stock, that's a separate Adjustment (`EXPIRED_WRITE_OFF` or similar) which posts via the adjustment mapping.

## Journal Entry Builder

```ts
// lib/accounting/journal.ts
export type JournalLine = {
  account: string;       // '1130'
  accountName: string;   // 'Inventory'
  debit: Decimal;
  credit: Decimal;
};

export type JournalEntry = {
  date: Date;
  reference: string;     // doc number (GR-2026-0001)
  description: string;   // human description
  movementId: bigint;    // source movement
  branchId: string;
  branchCode: string;
  lines: JournalLine[];  // always balances: sum(debit) = sum(credit)
};

export function buildJournalEntries(input: {
  fromDate: Date;
  toDate: Date;
  branchId?: string;
}): Promise<JournalEntry[]>;
```

Implementation reads `StockMovement` rows in the period (excluding TRANSFER_*), joins to source documents for context (reason, supplier, vat info), and applies the mapping table above.

The journal entries are **grouped by source document** when displayed:
- One Goods Receipt with 5 lines → 5 movements → 1 grouped entry with 5 inventory debits + 1 AP credit.
- One Stock Issue with 3 lines → 3 movements → 1 grouped entry with 3 inventory credits + 1 COGS debit (or split debits if reasons differ — but in practice one issue has one reason).

For the on-screen table, expand to per-line for clarity. For CSV export, also per-line (one row per debit and per credit half).

## Period Close

The Accounting Export operates on a calendar month period. There's no "close" action that locks the period — accounting is read-only. But the view does compute period-bounding values:

```
Opening inventory value (at start of period)
+ Receipts in period             (Dr Inventory side)
- Issues in period               (Cr Inventory side, all reasons)
± Adjustments in period          (Dr or Cr Inventory)
─────────────────────────────────
Closing inventory value (at end of period)
```

**Opening value** for a branch + period = sum over all items: `qtyOnHand at startOfPeriod × averageCost at startOfPeriod`.

For an item in a branch, the "as-of" qty is computed by replaying movements:

```
qtyAt(t) = sum(movement.qtyDelta) for movements where occurredAt < t
```

For prototype simplicity, store this as a snapshot when needed, OR compute on-demand for the period view (acceptable for small datasets).

If `qtyAt(t) × averageCostAt(t)` is needed, average cost replay is more complex. The prototype takes a shortcut: **opening value = sum of `totalCost` of all movements before period start**, treating the historical ledger as the source of truth. This works because:

```
sum(totalCost of all movements up to T) = current value at T
```

(because `totalCost` is signed: receipts +, issues -, etc., and weighted average is internally consistent with this).

## CSV Export Format

Filename: `wind-accounting-{branchCode}-{YYYY-MM}.csv`

Columns:

```csv
Date,DocReference,DocType,BranchCode,Item,Lot,Account,AccountName,Debit,Credit,Description
2026-05-06,GR-2026-0123,Receipt,CWH,Botox 100u,BT26041A,1130,Inventory,85000.00,0.00,Receive from Allergan Thailand
2026-05-06,GR-2026-0123,Receipt,CWH,,,1131,VAT Receivable,5950.00,0.00,VAT 7% on GR-2026-0123
2026-05-06,GR-2026-0123,Receipt,CWH,,,2110,Accounts Payable,0.00,90950.00,Payable to Allergan Thailand
2026-05-06,SI-2026-0089,Issue,TLR,Botox 100u,BT25092,5110,Cost of Goods Sold,8500.00,0.00,Used in treatment
2026-05-06,SI-2026-0089,Issue,TLR,Botox 100u,BT25092,1130,Inventory,0.00,8500.00,Issue from inventory
```

- All amounts as raw numbers with 2 decimals, no currency symbol, no thousands separator, period as decimal point. (Accounting software expects this.)
- One row per ledger half. Debit row has Credit=0.00, Credit row has Debit=0.00.
- Item and Lot may be blank for summary lines (VAT, AP).
- Encoding: UTF-8 with BOM (Thai-friendly when imported into Excel).

## On-Screen View — `/reports/accounting-export`

### Header

```
Accounting Export                                    [BM only]
─────────────────────────────────────────────────────────────
Period: [May 2026 ▾]   Branch: [All branches ▾]   [Export CSV]
```

### Section 1 — Summary cards (4 cards in a row)

```
┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐
│ Receipts        │ │ COGS            │ │ Adjustments     │ │ Net change      │
│ ฿1,847,500.00   │ │ -฿1,432,200.00  │ │ -฿18,400.00     │ │ +฿396,900.00    │
│ 23 documents    │ │ 412 issues      │ │ 7 documents     │ │ vs prior period │
└─────────────────┘ └─────────────────┘ └─────────────────┘ └─────────────────┘
```

### Section 2 — Inventory reconciliation

```
┌──────────────────────────────────────────────────────────┐
│ Inventory value reconciliation — May 2026                │
├──────────────────────────────────────────────────────────┤
│ Opening balance (May 1)             ฿2,430,500.00        │
│   + Receipts                        +฿1,847,500.00       │
│   − COGS (issues to treatment)      -฿1,432,200.00       │
│   − Inventory loss (write-offs)     -฿18,400.00          │
│   ± Count variance                  +฿2,800.00           │
│ ────────────────────────────────────────────────         │
│ Closing balance (May 31)            ฿2,830,200.00        │
│ Computed inventory value (live)     ฿2,830,200.00     ✓  │
└──────────────────────────────────────────────────────────┘
```

If the computed live value matches the reconciliation, show ✓. If it diverges, show ✗ with explanation (typically means a movement was reversed mid-period — show the discrepancy doc list).

### Section 3 — Journal entries table

Sortable, filterable, paginated.

| Date | Doc | Type | Branch | Account | Account name | Debit | Credit | Description |
|---|---|---|---|---|---|---|---|---|

Footer row: total debits, total credits (must balance to the dollar).

### Section 4 — Transfers (informational, no GL impact)

Collapsible section.

| Date | Doc | From | To | Items | Total value |
|---|---|---|---|---|---|

### Section 5 — Notes for accountant

A static text panel:

```
Notes for accountant
- All amounts are in THB.
- Inventory account (1130) totals match closing balance.
- VAT (1131) entries are input VAT only. Output VAT comes from POS/treatment system.
- Transfers are inter-branch moves and have no GL impact in this report.
- Cost basis: weighted average per item per branch.
- For questions, contact: <branch manager email>
```

## Edge cases

### Movement reversal mid-period
A movement reversal creates a counter-movement. The export includes both, which net to zero in the period totals. Show as two rows in the journal table.

### Period spanning a year-end
Out of scope for prototype. The picker only supports single-month periods.

### Items received but not yet invoiced (GRNI)
Out of scope. Receipts assume invoice is concurrent.

### Foreign currency
Out of scope. THB only.

## API surface

See `07-api-contracts.md`:

- `GET /api/reports/accounting-export?period=YYYY-MM[&branchId=X]` → returns the structured journal entries + reconciliation
- `GET /api/reports/accounting-export/download.csv?period=YYYY-MM[&branchId=X]` → streams CSV

Both endpoints are Manager-only (`can.viewCost` required).

## Test cases

1. **Receipt with VAT included → projects 3 lines (Dr Inv, Dr VAT, Cr AP) summing to balanced.**
2. **Issue with reason USED_IN_TREATMENT → projects Dr COGS, Cr Inventory.**
3. **Adjustment with reason DAMAGE → projects Dr Loss-Damage, Cr Inventory.**
4. **Approved count with positive variance → projects Dr Inventory, Cr Count Variance.**
5. **Transfer between branches → no journal entries.**
6. **Reconciliation: sum of period entries' Inventory side equals closing - opening.**
7. **CSV export is balanced (sum debits = sum credits).**
8. **Stock Officer requesting accounting export → 403 FORBIDDEN.**
