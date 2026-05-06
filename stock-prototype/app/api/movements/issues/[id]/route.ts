import { type NextRequest } from 'next/server'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { NotFoundError } from '@/lib/errors'

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession()
    const { id } = await params
    const canViewCost = session.user.role === 'BRANCH_MANAGER'

    const issue = await db.stockIssue.findUnique({
      where: { id },
      include: {
        branch: true,
        lines: {
          include: {
            issue: { select: { branchId: true } },
          },
        },
        movements: {
          include: { item: true, lot: true },
          orderBy: { occurredAt: 'asc' },
        },
        approval: {
          include: {
            requestedBy: { select: { id: true, fullName: true } },
            approvedBy: { select: { id: true, fullName: true } },
          },
        },
      },
    })

    if (!issue) throw new NotFoundError('Issue not found')

    if (
      session.user.role === 'STOCK_OFFICER' &&
      issue.branchId !== session.user.branchId
    ) {
      throw new NotFoundError('Issue not found')
    }

    const itemIds = [...new Set(issue.lines.map((l) => l.itemId))]
    const items = await db.item.findMany({
      where: { id: { in: itemIds } },
      select: { id: true, name: true, sku: true },
    })
    const itemMap = Object.fromEntries(items.map((i) => [i.id, i]))

    const lotIds = issue.lines
      .map((l) => l.lotId)
      .filter((id): id is string => id !== null)
    const lots = await db.lot.findMany({
      where: { id: { in: lotIds } },
      select: { id: true, lotNumber: true },
    })
    const lotMap = Object.fromEntries(lots.map((l) => [l.id, l]))

    return ok({
      id: issue.id,
      docNumber: issue.docNumber,
      status: issue.status,
      branchId: issue.branchId,
      branchName: issue.branch.name,
      reason: issue.reason,
      reference: issue.reference,
      occurredAt: issue.occurredAt,
      notes: issue.notes,
      totalValue: canViewCost ? issue.totalValue.toString() : undefined,
      createdAt: issue.createdAt,
      lines: issue.lines.map((l) => ({
        id: l.id,
        itemId: l.itemId,
        itemName: itemMap[l.itemId]?.name ?? l.itemId,
        itemSku: itemMap[l.itemId]?.sku ?? '',
        lotId: l.lotId,
        lotNumber: l.lotId ? lotMap[l.lotId]?.lotNumber : null,
        qty: l.qty.toString(),
        unitCost: canViewCost ? l.unitCost.toString() : undefined,
        lineTotal: canViewCost ? l.lineTotal.toString() : undefined,
        fefoOverridden: l.fefoOverridden,
        overrideReason: l.overrideReason,
      })),
      movements: issue.movements.map((m) => ({
        id: m.id.toString(),
        type: m.type,
        itemId: m.itemId,
        itemName: m.item.name,
        lotId: m.lotId,
        lotNumber: m.lot?.lotNumber,
        qtyDelta: m.qtyDelta.toString(),
        unitCost: canViewCost ? m.unitCost.toString() : undefined,
        totalCost: canViewCost ? m.totalCost.toString() : undefined,
        occurredAt: m.occurredAt,
      })),
      approval: issue.approval
        ? {
            id: issue.approval.id,
            status: issue.approval.status,
            requestedById: issue.approval.requestedById,
            requestedByName: issue.approval.requestedBy.fullName,
            requestReason: issue.approval.requestReason,
            approvedById: issue.approval.approvedById,
            approvedByName: issue.approval.approvedBy?.fullName ?? null,
            decidedAt: issue.approval.decidedAt,
            decisionNote: issue.approval.decisionNote,
            createdAt: issue.approval.createdAt,
          }
        : null,
      totalQty: issue.lines
        .reduce((sum, l) => sum.plus(new Decimal(l.qty.toString())), new Decimal(0))
        .toString(),
    })
  } catch (e) {
    return err(e)
  }
}
