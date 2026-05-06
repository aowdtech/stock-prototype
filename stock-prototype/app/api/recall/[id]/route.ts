import { type NextRequest } from 'next/server'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { AuthorizationError, NotFoundError } from '@/lib/errors'

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession()
    if (session.user.role !== 'BRANCH_MANAGER') throw new AuthorizationError('Manager only')

    const { id } = await params

    const recall = await db.recall.findUnique({
      where: { id },
      include: {
        traces: {
          include: {
            lot: {
              include: {
                supplier: { select: { id: true, name: true } },
                stockOnHand: {
                  include: { branch: { select: { id: true, name: true } } },
                },
              },
            },
          },
        },
      },
    })

    if (!recall) throw new NotFoundError('Recall not found')

    // Fetch the affected item
    const item = await db.item.findUnique({
      where: { id: recall.affectedItemId },
      select: { id: true, sku: true, name: true, baseUom: true },
    })

    // Fetch resolver name if resolved
    const resolver = recall.resolvedById
      ? await db.user.findUnique({
          where: { id: recall.resolvedById },
          select: { fullName: true },
        })
      : null

    // Fetch creator name
    const creator = await db.user.findUnique({
      where: { id: recall.createdById },
      select: { fullName: true },
    })

    // Build lot trace: for each recalled lot, upstream receipts + downstream issues
    const lotIds = recall.traces.map((t) => t.lotId)

    // Upstream: GoodsReceiptLines for these lots
    const receiptLines = await db.goodsReceiptLine.findMany({
      where: { lotNumber: { in: recall.affectedLotNumbers.split(',') } },
      include: {
        receipt: {
          include: {
            supplier: { select: { id: true, name: true } },
            branch: { select: { id: true, name: true } },
          },
        },
      },
    })

    // Downstream: StockIssueLines for these lots
    const issueLines = await db.stockIssueLine.findMany({
      where: { lotId: { in: lotIds } },
      include: {
        issue: {
          include: { branch: { select: { id: true, name: true } } },
        },
      },
    })

    const upstreamReceipts = receiptLines.map((l) => ({
      receiptId: l.receiptId,
      docNumber: l.receipt.docNumber,
      supplierName: l.receipt.supplier.name,
      branchName: l.receipt.branch.name,
      receivedDate: l.receipt.receivedDate.toISOString().split('T')[0],
      qty: l.qty.toString(),
      unitCost: l.unitCost.toString(),
    }))

    const downstreamIssues = issueLines.map((l) => ({
      issueId: l.issueId,
      docNumber: l.issue.docNumber,
      branchName: l.issue.branch.name,
      occurredAt: l.issue.occurredAt.toISOString(),
      qty: l.qty.toString(),
    }))

    const tracesByBranch = recall.traces.map((t) => {
      const currentQty = t.lot.stockOnHand.reduce(
        (sum, s) => sum.plus(new Decimal(s.qtyOnHand.toString())),
        new Decimal(0),
      )
      return {
        traceId: t.id,
        lotId: t.lotId,
        lotNumber: t.lot.lotNumber,
        expiryDate: t.lot.expiryDate.toISOString().split('T')[0],
        supplierName: t.lot.supplier?.name ?? '-',
        branchId: t.branchId,
        branchName: t.lot.stockOnHand.find((s) => s.branchId === t.branchId)?.branch.name ?? t.branchId,
        qtyAffected: t.qtyAffected.toString(),
        qtyHeld: t.qtyHeld.toString(),
        qtyConsumed: t.qtyConsumed.toString(),
        currentQtyOnHand: currentQty.toFixed(4),
      }
    })

    return ok({
      id: recall.id,
      docNumber: recall.docNumber,
      status: recall.status,
      initiatedAt: recall.initiatedAt.toISOString(),
      resolvedAt: recall.resolvedAt?.toISOString() ?? null,
      reason: recall.reason,
      source: recall.source,
      affectedLotNumbers: recall.affectedLotNumbers,
      resolutionNote: recall.resolutionNote ?? null,
      createdByName: creator?.fullName ?? '',
      resolvedByName: resolver?.fullName ?? null,
      item,
      tracesByBranch,
      upstreamReceipts,
      downstreamIssues,
    })
  } catch (e) {
    return err(e)
  }
}
