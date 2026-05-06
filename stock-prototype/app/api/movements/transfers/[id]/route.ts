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

    const transfer = await db.transfer.findUnique({
      where: { id },
      include: {
        sourceBranch: true,
        destBranch: true,
        lines: {
          include: {
            transfer: { select: { sourceBranchId: true } },
          },
        },
        movements: {
          include: { item: true, lot: true },
          orderBy: { occurredAt: 'asc' },
        },
      },
    })

    if (!transfer) throw new NotFoundError('Transfer not found')

    if (
      session.user.role === 'STOCK_OFFICER' &&
      transfer.sourceBranchId !== session.user.branchId &&
      transfer.destBranchId !== session.user.branchId
    ) {
      throw new NotFoundError('Transfer not found')
    }

    const itemIds = [...new Set(transfer.lines.map((l) => l.itemId))]
    const items = await db.item.findMany({
      where: { id: { in: itemIds } },
      select: { id: true, name: true, sku: true },
    })
    const itemMap = Object.fromEntries(items.map((i) => [i.id, i]))

    const lotIds = transfer.lines
      .map((l) => l.lotId)
      .filter((id): id is string => id !== null)
    const lots = await db.lot.findMany({
      where: { id: { in: lotIds } },
      select: { id: true, lotNumber: true },
    })
    const lotMap = Object.fromEntries(lots.map((l) => [l.id, l]))

    return ok({
      id: transfer.id,
      docNumber: transfer.docNumber,
      status: transfer.status,
      sourceBranchId: transfer.sourceBranchId,
      sourceBranchName: transfer.sourceBranch.name,
      destBranchId: transfer.destBranchId,
      destBranchName: transfer.destBranch.name,
      notes: transfer.notes,
      shippedAt: transfer.shippedAt,
      receivedAt: transfer.receivedAt,
      createdAt: transfer.createdAt,
      lines: transfer.lines.map((l) => ({
        id: l.id,
        itemId: l.itemId,
        itemName: itemMap[l.itemId]?.name ?? l.itemId,
        itemSku: itemMap[l.itemId]?.sku ?? '',
        lotId: l.lotId,
        lotNumber: l.lotId ? lotMap[l.lotId]?.lotNumber : null,
        qtySent: l.qtySent.toString(),
        qtyReceived: l.qtyReceived?.toString() ?? null,
        unitCost: canViewCost ? l.unitCost.toString() : undefined,
        discrepancyNote: l.discrepancyNote,
        hasDiscrepancy:
          l.qtyReceived !== null &&
          !new Decimal(l.qtyReceived.toString()).eq(new Decimal(l.qtySent.toString())),
      })),
      movements: transfer.movements.map((m) => ({
        id: m.id.toString(),
        type: m.type,
        branchId: m.branchId,
        itemId: m.itemId,
        itemName: m.item.name,
        lotId: m.lotId,
        lotNumber: m.lot?.lotNumber,
        qtyDelta: m.qtyDelta.toString(),
        unitCost: canViewCost ? m.unitCost.toString() : undefined,
        totalCost: canViewCost ? m.totalCost.toString() : undefined,
        occurredAt: m.occurredAt,
      })),
      totalQtySent: transfer.lines
        .reduce((s, l) => s.plus(new Decimal(l.qtySent.toString())), new Decimal(0))
        .toString(),
    })
  } catch (e) {
    return err(e)
  }
}
