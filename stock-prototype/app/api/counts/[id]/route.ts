import { type NextRequest } from 'next/server'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { NotFoundError } from '@/lib/errors'
import { THRESHOLDS } from '@/lib/thresholds'

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession()
    const { id } = await params
    const canViewCost = session.user.role === 'BRANCH_MANAGER'

    const cs = await db.countSession.findUnique({
      where: { id },
      include: {
        branch: true,
        lines: {
          orderBy: { id: 'asc' },
        },
        approval: {
          include: {
            requestedBy: { select: { id: true, fullName: true } },
            approvedBy: { select: { id: true, fullName: true } },
          },
        },
      },
    })

    if (!cs) throw new NotFoundError('Count session not found')
    if (session.user.role === 'STOCK_OFFICER' && cs.branchId !== session.user.branchId) {
      throw new NotFoundError('Count session not found')
    }

    const itemIds = [...new Set(cs.lines.map((l) => l.itemId))]
    const items = await db.item.findMany({
      where: { id: { in: itemIds } },
      select: { id: true, name: true, sku: true, baseUom: true },
    })
    const itemMap = Object.fromEntries(items.map((i) => [i.id, i]))

    const lotIds = cs.lines.map((l) => l.lotId).filter((id): id is string => id !== null)
    const lots = await db.lot.findMany({
      where: { id: { in: lotIds } },
      select: { id: true, lotNumber: true },
    })
    const lotMap = Object.fromEntries(lots.map((l) => [l.id, l]))

    const avgCostMap: Record<string, Decimal> = {}
    if (canViewCost) {
      const sohRecords = await db.stockOnHand.findMany({
        where: {
          branchId: cs.branchId,
          itemId: { in: itemIds },
        },
        select: { itemId: true, averageCost: true },
      })
      for (const r of sohRecords) {
        avgCostMap[r.itemId] = new Decimal(r.averageCost.toString())
      }
    }

    return ok({
      id: cs.id,
      docNumber: cs.docNumber,
      type: cs.type,
      status: cs.status,
      branchId: cs.branchId,
      branchName: cs.branch.name,
      isBlind: cs.isBlind,
      scheduledAt: cs.scheduledAt,
      startedAt: cs.startedAt,
      completedAt: cs.completedAt,
      notes: cs.notes,
      createdAt: cs.createdAt,
      lines: cs.lines.map((l) => {
        const item = itemMap[l.itemId]
        const avgCost = avgCostMap[l.itemId] ?? new Decimal(0)
        const varianceQty = l.varianceQty ? new Decimal(l.varianceQty.toString()) : null
        const varianceValue = varianceQty && canViewCost
          ? varianceQty.abs().times(avgCost)
          : null
        const flagged =
          varianceQty !== null &&
          (varianceQty.abs().div(new Decimal(l.systemQty.toString()).plus(0.0001)).gt(THRESHOLDS.COUNT_VARIANCE_PCT) ||
            (canViewCost && varianceValue !== null && varianceValue.gt(THRESHOLDS.COUNT_VARIANCE_VALUE)))

        return {
          id: l.id,
          itemId: l.itemId,
          itemName: item?.name ?? l.itemId,
          itemSku: item?.sku ?? '',
          lotId: l.lotId,
          lotNumber: l.lotId ? lotMap[l.lotId]?.lotNumber ?? null : null,
          systemQty: cs.isBlind ? undefined : l.systemQty.toString(),
          countedQty: l.countedQty?.toString() ?? null,
          recountedQty: l.recountedQty?.toString() ?? null,
          varianceQty: l.varianceQty?.toString() ?? null,
          varianceValue: canViewCost && varianceValue ? varianceValue.toString() : undefined,
          needsRecount: l.needsRecount,
          flagged,
          notes: l.notes,
        }
      }),
      approval: cs.approval
        ? {
            id: cs.approval.id,
            status: cs.approval.status,
            requestedByName: cs.approval.requestedBy.fullName,
            approvedByName: cs.approval.approvedBy?.fullName ?? null,
            decidedAt: cs.approval.decidedAt,
            decisionNote: cs.approval.decisionNote,
          }
        : null,
    })
  } catch (e) {
    return err(e)
  }
}
