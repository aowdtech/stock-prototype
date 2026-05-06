import { type NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { err } from '@/lib/response'
import { AuthorizationError, ValidationError } from '@/lib/errors'
import { buildJournalEntries } from '@/lib/accounting/journal'
import { buildCsv } from '@/lib/csv'
import { formatDate } from '@/lib/format'

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    if (session.user.role !== 'BRANCH_MANAGER') throw new AuthorizationError('Manager only')

    const sp = req.nextUrl.searchParams
    const period = sp.get('period')
    const branchId = sp.get('branchId') ?? undefined

    if (!period || !/^\d{4}-\d{2}$/.test(period)) {
      throw new ValidationError('period must be YYYY-MM format')
    }

    const [year, month] = period.split('-').map(Number)
    const fromDate = new Date(year, month - 1, 1, 0, 0, 0, 0)
    const toDate = new Date(year, month, 0, 23, 59, 59, 999)

    const { entries } = await buildJournalEntries({ fromDate, toDate, branchId })

    const headers = [
      'Date',
      'DocReference',
      'DocType',
      'BranchCode',
      'Item',
      'Lot',
      'Account',
      'AccountName',
      'Debit',
      'Credit',
      'Description',
    ]

    const rows: (string | number)[][] = []
    for (const entry of entries) {
      const dateStr = formatDate(entry.date)
      for (const l of entry.lines) {
        rows.push([
          dateStr,
          entry.reference,
          entry.docType,
          entry.branchCode,
          l.account === '1130' || l.account === '5110' || l.account === '5210' || l.account === '5220' || l.account === '5230' || l.account === '5240' || l.account === '5290'
            ? entry.itemName
            : '',
          l.account === '1130' && entry.lotNumber ? entry.lotNumber : '',
          l.account,
          l.accountName,
          l.debit.toFixed(2),
          l.credit.toFixed(2),
          entry.description,
        ])
      }
    }

    const branchLabel = branchId ? branchId.slice(0, 6) : 'ALL'
    const filename = `wind-accounting-${branchLabel}-${period}.csv`
    const csv = buildCsv(headers, rows)

    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    })
  } catch (e) {
    return err(e)
  }
}
