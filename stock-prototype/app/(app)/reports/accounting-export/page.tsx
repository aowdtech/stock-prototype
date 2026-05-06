import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Download, ChevronDown } from 'lucide-react'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { buildJournalEntries } from '@/lib/accounting/journal'
import { formatMoney, formatDate } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Accounting Export — WIND CLINIC Stock' }

const CURRENT_YEAR = new Date().getFullYear()
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function periodOptions() {
  const opts: { value: string; label: string }[] = []
  for (let m = 12; m >= 1; m--) {
    const mm = m.toString().padStart(2, '0')
    opts.push({ value: `${CURRENT_YEAR}-${mm}`, label: `${MONTHS[m - 1]} ${CURRENT_YEAR}` })
  }
  // Also add prior year
  for (let m = 12; m >= 1; m--) {
    const mm = m.toString().padStart(2, '0')
    opts.push({
      value: `${CURRENT_YEAR - 1}-${mm}`,
      label: `${MONTHS[m - 1]} ${CURRENT_YEAR - 1}`,
    })
  }
  return opts
}

interface Props {
  searchParams: Promise<{ period?: string; branchId?: string }>
}

export default async function AccountingExportPage({ searchParams }: Props) {
  const session = await getSession()
  if (session.user.role !== 'BRANCH_MANAGER') redirect('/dashboard')

  const sp = await searchParams
  const now = new Date()
  const defaultPeriod = `${now.getFullYear()}-${(now.getMonth() + 1).toString().padStart(2, '0')}`
  const period = sp.period ?? defaultPeriod
  const branchId = sp.branchId ?? undefined

  const [year, month] = period.split('-').map(Number)
  const fromDate = new Date(year, month - 1, 1, 0, 0, 0, 0)
  const toDate = new Date(year, month, 0, 23, 59, 59, 999)

  const [{ entries, summary }, branches, transfers] = await Promise.all([
    buildJournalEntries({ fromDate, toDate, branchId }),
    db.branch.findMany({ where: { isActive: true }, orderBy: { code: 'asc' } }),
    db.transfer.findMany({
      where: {
        status: { in: ['COMPLETED', 'DISCREPANCY'] },
        shippedAt: { gte: fromDate, lte: toDate },
        ...(branchId
          ? { OR: [{ sourceBranchId: branchId }, { destBranchId: branchId }] }
          : {}),
      },
      include: {
        sourceBranch: { select: { name: true } },
        destBranch: { select: { name: true } },
        lines: { select: { qtySent: true, unitCost: true } },
      },
      orderBy: { shippedAt: 'desc' },
    }),
  ])

  // Reconciliation
  const closingCalc = summary.openingValue
    .plus(summary.receiptTotal)
    .minus(summary.cogsTotal)
    .plus(summary.adjustmentTotal)

  const reconciles = closingCalc
    .minus(summary.closingLiveValue)
    .abs()
    .lt(new Decimal('0.01'))

  // Journal totals
  let totalDebits = new Decimal(0)
  let totalCredits = new Decimal(0)
  for (const e of entries) {
    for (const l of e.lines) {
      totalDebits = totalDebits.plus(l.debit)
      totalCredits = totalCredits.plus(l.credit)
    }
  }

  const periodLabel = `${MONTHS[month - 1]} ${year}`
  const csvParams = new URLSearchParams({ period, ...(branchId ? { branchId } : {}) })

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-lg font-medium">Accounting Export</h1>
          <p className="text-xs text-muted-foreground">Manager only · Read-only journal projection</p>
        </div>
        <Link href={`/api/reports/accounting-export/download.csv?${csvParams}`}>
          <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5">
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
        </Link>
      </div>

      {/* Period + Branch filter */}
      <form method="get" className="flex gap-2 flex-wrap">
        <select
          name="period"
          defaultValue={period}
          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
        >
          {periodOptions().map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <select
          name="branchId"
          defaultValue={branchId ?? ''}
          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
        >
          <option value="">All branches</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>
        <button type="submit" className="h-8 rounded-md border px-2 text-xs hover:bg-accent">
          View
        </button>
      </form>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-md border p-3">
          <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Receipts</p>
          <p className="text-base font-semibold mt-1 text-green-700">
            {formatMoney(summary.receiptTotal.toFixed(2))}
          </p>
          <p className="text-[10px] text-muted-foreground">{summary.receiptCount} documents</p>
        </div>
        <div className="rounded-md border p-3">
          <p className="text-[10px] text-muted-foreground uppercase tracking-wide">COGS</p>
          <p className="text-base font-semibold mt-1 text-red-700">
            -{formatMoney(summary.cogsTotal.toFixed(2))}
          </p>
          <p className="text-[10px] text-muted-foreground">{summary.issueCount} documents</p>
        </div>
        <div className="rounded-md border p-3">
          <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Adjustments</p>
          <p className={cn(
            'text-base font-semibold mt-1',
            summary.adjustmentTotal.gte(0) ? 'text-blue-700' : 'text-amber-700',
          )}>
            {summary.adjustmentTotal.gte(0) ? '+' : ''}
            {formatMoney(summary.adjustmentTotal.toFixed(2))}
          </p>
          <p className="text-[10px] text-muted-foreground">{summary.adjustmentCount} documents</p>
        </div>
        <div className="rounded-md border p-3">
          <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Net Change</p>
          <p className={cn(
            'text-base font-semibold mt-1',
            summary.receiptTotal.minus(summary.cogsTotal).plus(summary.adjustmentTotal).gte(0)
              ? 'text-green-700'
              : 'text-red-700',
          )}>
            {formatMoney(
              summary.receiptTotal.minus(summary.cogsTotal).plus(summary.adjustmentTotal).toFixed(2),
            )}
          </p>
          <p className="text-[10px] text-muted-foreground">vs prior period</p>
        </div>
      </div>

      {/* Reconciliation */}
      <div className="overflow-x-auto rounded-md border">
        <div className="border-b bg-muted/30 px-4 py-2">
          <p className="text-xs font-medium">Inventory Reconciliation — {periodLabel}</p>
        </div>
        <div className="p-4 space-y-1 text-xs">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Opening balance ({formatDate(fromDate)})</span>
            <span className="font-mono tabular-nums">{formatMoney(summary.openingValue.toFixed(2))}</span>
          </div>
          <div className="flex justify-between text-green-700">
            <span>+ Receipts</span>
            <span className="font-mono tabular-nums">+{formatMoney(summary.receiptTotal.toFixed(2))}</span>
          </div>
          <div className="flex justify-between text-red-700">
            <span>− COGS (issues)</span>
            <span className="font-mono tabular-nums">-{formatMoney(summary.cogsTotal.toFixed(2))}</span>
          </div>
          {!summary.adjustmentTotal.isZero() && (
            <div className={cn(
              'flex justify-between',
              summary.adjustmentTotal.gte(0) ? 'text-blue-700' : 'text-amber-700',
            )}>
              <span>± Adjustments</span>
              <span className="font-mono tabular-nums">
                {summary.adjustmentTotal.gte(0) ? '+' : ''}
                {formatMoney(summary.adjustmentTotal.toFixed(2))}
              </span>
            </div>
          )}
          <div className="border-t pt-1 flex justify-between font-medium">
            <span>Closing balance ({formatDate(toDate)})</span>
            <span className="font-mono tabular-nums">{formatMoney(closingCalc.toFixed(2))}</span>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <span>Computed live value</span>
            <span className="font-mono tabular-nums flex items-center gap-1">
              {formatMoney(summary.closingLiveValue.toFixed(2))}
              <span className={reconciles ? 'text-green-600' : 'text-red-600'}>
                {reconciles ? '✓' : '✗'}
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* Journal entries table */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium">Journal Entries</h2>
          <span className="text-xs text-muted-foreground">{entries.length} movements</span>
        </div>

        {entries.length === 0 ? (
          <div className="rounded-md border border-dashed p-8 text-center">
            <p className="text-xs text-muted-foreground">No journal entries for this period.</p>
          </div>
        ) : (
          <div className="rounded-md border overflow-x-auto">
            <table className="w-full text-xs min-w-[900px]">
              <thead>
                <tr className="border-b bg-muted/30">
                  <th className="text-left px-3 py-2 font-medium">Date</th>
                  <th className="text-left px-3 py-2 font-medium">Doc</th>
                  <th className="text-left px-3 py-2 font-medium">Type</th>
                  <th className="text-left px-3 py-2 font-medium">Branch</th>
                  <th className="text-left px-3 py-2 font-medium">Account</th>
                  <th className="text-left px-3 py-2 font-medium">Account Name</th>
                  <th className="text-right px-3 py-2 font-medium">Debit</th>
                  <th className="text-right px-3 py-2 font-medium">Credit</th>
                  <th className="text-left px-3 py-2 font-medium hidden lg:table-cell">Description</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry, ei) =>
                  entry.lines.map((l, li) => (
                    <tr
                      key={`${ei}-${li}`}
                      className={cn(
                        'border-b last:border-0',
                        li > 0 ? 'bg-muted/5' : 'hover:bg-muted/10',
                      )}
                    >
                      <td className="px-3 py-1.5 text-muted-foreground">
                        {li === 0 ? formatDate(entry.date) : ''}
                      </td>
                      <td className="px-3 py-1.5 font-mono text-[11px] text-blue-600">
                        {li === 0 ? entry.reference : ''}
                      </td>
                      <td className="px-3 py-1.5 text-muted-foreground">
                        {li === 0 ? entry.docType : ''}
                      </td>
                      <td className="px-3 py-1.5 text-muted-foreground">
                        {li === 0 ? entry.branchCode : ''}
                      </td>
                      <td className="px-3 py-1.5 font-mono">{l.account}</td>
                      <td className="px-3 py-1.5">{l.accountName}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {l.debit.gt(0) ? l.debit.toFixed(2) : ''}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums text-muted-foreground">
                        {l.credit.gt(0) ? l.credit.toFixed(2) : ''}
                      </td>
                      <td className="px-3 py-1.5 text-muted-foreground hidden lg:table-cell">
                        {li === 0 ? entry.description : ''}
                      </td>
                    </tr>
                  )),
                )}
              </tbody>
              <tfoot>
                <tr className="border-t bg-muted/20 font-medium">
                  <td colSpan={6} className="px-3 py-2 text-xs">Totals</td>
                  <td className="px-3 py-2 text-right tabular-nums text-xs">
                    {totalDebits.toFixed(2)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-xs text-muted-foreground">
                    {totalCredits.toFixed(2)}
                  </td>
                  <td className="px-3 py-2 text-xs hidden lg:table-cell">
                    <span className={totalDebits.minus(totalCredits).abs().lt(new Decimal('0.01')) ? 'text-green-600' : 'text-red-600'}>
                      {totalDebits.minus(totalCredits).abs().lt(new Decimal('0.01')) ? '✓ Balanced' : '✗ Out of balance'}
                    </span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Transfers — informational */}
      <details className="overflow-x-auto rounded-md border">
        <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 text-xs font-medium select-none hover:bg-muted/20">
          <ChevronDown className="h-3.5 w-3.5" />
          Transfers (informational only — no GL impact) · {transfers.length}
        </summary>
        {transfers.length === 0 ? (
          <div className="px-4 pb-4 text-xs text-muted-foreground">
            No completed transfers in this period.
          </div>
        ) : (
          <div className="border-t overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b bg-muted/10">
                  <th className="text-left px-3 py-2 font-medium">Doc</th>
                  <th className="text-left px-3 py-2 font-medium">Shipped</th>
                  <th className="text-left px-3 py-2 font-medium">From</th>
                  <th className="text-left px-3 py-2 font-medium">To</th>
                  <th className="text-right px-3 py-2 font-medium">Lines</th>
                  <th className="text-right px-3 py-2 font-medium">Value</th>
                </tr>
              </thead>
              <tbody>
                {transfers.map((t) => {
                  const val = t.lines.reduce(
                    (s, l) =>
                      s + parseFloat(l.qtySent.toString()) * parseFloat(l.unitCost.toString()),
                    0,
                  )
                  return (
                    <tr key={t.id} className="border-b last:border-0 hover:bg-muted/10">
                      <td className="px-3 py-2 font-mono text-[11px] text-blue-600">
                        <Link href={`/movements/transfers/${t.id}`} className="hover:underline">
                          {t.docNumber}
                        </Link>
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {t.shippedAt ? formatDate(t.shippedAt) : '-'}
                      </td>
                      <td className="px-3 py-2">{t.sourceBranch.name}</td>
                      <td className="px-3 py-2">{t.destBranch.name}</td>
                      <td className="px-3 py-2 text-right">{t.lines.length}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatMoney(val.toFixed(2))}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </details>

      {/* Notes for accountant */}
      <div className="rounded-md border bg-muted/10 p-4 space-y-1.5">
        <p className="text-xs font-medium">Notes for accountant</p>
        <ul className="text-xs text-muted-foreground space-y-0.5 list-disc list-inside">
          <li>All amounts are in THB.</li>
          <li>Inventory account (1130) closing total matches the reconciliation above.</li>
          <li>VAT entries (1131) are input VAT only. Output VAT comes from the POS/treatment system.</li>
          <li>Transfers are inter-branch movements and have no GL impact in this report.</li>
          <li>Cost basis: weighted average per item per branch.</li>
          <li>Contact: {session.user.email}</li>
        </ul>
      </div>
    </div>
  )
}
