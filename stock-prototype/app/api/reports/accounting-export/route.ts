import { type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { AuthorizationError, ValidationError } from '@/lib/errors'
import { buildJournalEntries } from '@/lib/accounting/journal'

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    if (session.user.role !== 'BRANCH_MANAGER') throw new AuthorizationError('Manager only')

    const sp = req.nextUrl.searchParams
    const period = sp.get('period') // YYYY-MM
    const branchId = sp.get('branchId') ?? undefined

    if (!period || !/^\d{4}-\d{2}$/.test(period)) {
      throw new ValidationError('period must be YYYY-MM format')
    }

    const [year, month] = period.split('-').map(Number)
    const fromDate = new Date(year, month - 1, 1, 0, 0, 0, 0)
    const toDate = new Date(year, month, 0, 23, 59, 59, 999)

    const { entries, summary } = await buildJournalEntries({ fromDate, toDate, branchId })

    // Fetch transfers in period for informational section
    const transfers = await db.transfer.findMany({
      where: {
        status: { in: ['COMPLETED', 'DISCREPANCY'] },
        shippedAt: { gte: fromDate, lte: toDate },
        ...(branchId
          ? { OR: [{ sourceBranchId: branchId }, { destBranchId: branchId }] }
          : {}),
      },
      include: {
        sourceBranch: { select: { name: true, code: true } },
        destBranch: { select: { name: true, code: true } },
        lines: { select: { qtySent: true, unitCost: true } },
      },
      orderBy: { shippedAt: 'desc' },
    })

    const transfersMapped = transfers.map((t) => {
      const totalValue = t.lines.reduce(
        (sum, l) => sum + parseFloat(l.qtySent.toString()) * parseFloat(l.unitCost.toString()),
        0,
      )
      return {
        id: t.id,
        docNumber: t.docNumber,
        shippedAt: t.shippedAt?.toISOString() ?? null,
        fromBranch: t.sourceBranch.name,
        toBranch: t.destBranch.name,
        lineCount: t.lines.length,
        totalValue: totalValue.toFixed(2),
      }
    })

    // Serialise entries (BigInt → string)
    const serialisedEntries = entries.map((e) => ({
      date: e.date.toISOString(),
      reference: e.reference,
      docType: e.docType,
      description: e.description,
      movementId: e.movementId.toString(),
      branchId: e.branchId,
      branchCode: e.branchCode,
      itemName: e.itemName,
      lotNumber: e.lotNumber,
      lines: e.lines.map((l) => ({
        account: l.account,
        accountName: l.accountName,
        debit: l.debit.toFixed(2),
        credit: l.credit.toFixed(2),
      })),
    }))

    return ok({
      period,
      entries: serialisedEntries,
      transfers: transfersMapped,
      summary: {
        receiptTotal: summary.receiptTotal.toFixed(2),
        cogsTotal: summary.cogsTotal.toFixed(2),
        adjustmentTotal: summary.adjustmentTotal.toFixed(2),
        openingValue: summary.openingValue.toFixed(2),
        closingLiveValue: summary.closingLiveValue.toFixed(2),
        receiptCount: summary.receiptCount,
        issueCount: summary.issueCount,
        adjustmentCount: summary.adjustmentCount,
      },
    })
  } catch (e) {
    return err(e)
  }
}
