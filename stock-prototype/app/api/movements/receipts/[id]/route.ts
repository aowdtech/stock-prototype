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

    const receipt = await db.goodsReceipt.findUnique({
      where: { id },
      include: {
        branch: true,
        supplier: true,
        lines: {
          include: { receipt: { select: { docNumber: true } } },
        },
        movements: {
          include: { item: true, lot: true },
          orderBy: { occurredAt: 'asc' },
        },
      },
    })

    if (!receipt) throw new NotFoundError('Receipt not found')

    if (
      session.user.role === 'STOCK_OFFICER' &&
      receipt.branchId !== session.user.branchId
    ) {
      throw new NotFoundError('Receipt not found')
    }

    return ok({
      id: receipt.id,
      docNumber: receipt.docNumber,
      status: receipt.status,
      branchId: receipt.branchId,
      branchName: receipt.branch.name,
      supplierId: receipt.supplierId,
      supplierName: receipt.supplier.name,
      poReference: receipt.poReference,
      invoiceNumber: receipt.invoiceNumber,
      invoiceAmount: canViewCost ? receipt.invoiceAmount?.toString() : undefined,
      isVatIncluded: receipt.isVatIncluded,
      vatRate: receipt.vatRate.toString(),
      receivedDate: receipt.receivedDate,
      notes: receipt.notes,
      createdAt: receipt.createdAt,
      lines: receipt.lines.map((l) => ({
        id: l.id,
        itemId: l.itemId,
        lotNumber: l.lotNumber,
        manufactureDate: l.manufactureDate,
        expiryDate: l.expiryDate,
        qty: l.qty.toString(),
        unitCost: canViewCost ? l.unitCost.toString() : undefined,
        lineTotal: canViewCost ? l.lineTotal.toString() : undefined,
        notes: l.notes,
      })),
      movements: receipt.movements.map((m) => ({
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
      totalQty: receipt.lines
        .reduce((sum, l) => sum.plus(new Decimal(l.qty.toString())), new Decimal(0))
        .toString(),
      totalValue: canViewCost
        ? receipt.lines
            .reduce((sum, l) => sum.plus(new Decimal(l.lineTotal.toString())), new Decimal(0))
            .toString()
        : undefined,
    })
  } catch (e) {
    return err(e)
  }
}
