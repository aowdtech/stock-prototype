import { type NextRequest } from 'next/server'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { AuthorizationError, ValidationError } from '@/lib/errors'

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    if (session.user.role !== 'BRANCH_MANAGER') throw new AuthorizationError('Manager only')

    const sp = req.nextUrl.searchParams
    const lotNumber = sp.get('lotNumber')
    const itemId = sp.get('itemId')

    if (!lotNumber) throw new ValidationError('lotNumber is required')

    const lot = await db.lot.findFirst({
      where: {
        lotNumber,
        ...(itemId ? { itemId } : {}),
      },
      include: {
        item: { select: { id: true, sku: true, name: true, baseUom: true } },
        supplier: { select: { id: true, name: true } },
      },
    })

    if (!lot) {
      return ok({ lot: null, upstream: [], current: [], downstream: [] })
    }

    // Current stock per branch
    const stockPositions = await db.stockOnHand.findMany({
      where: { lotId: lot.id },
      include: { branch: { select: { id: true, name: true } } },
    })

    const current = stockPositions.map((s) => ({
      branchId: s.branchId,
      branchName: s.branch.name,
      qtyOnHand: new Decimal(s.qtyOnHand.toString()).toFixed(4),
      qtyReserved: new Decimal(s.qtyReserved.toString()).toFixed(4),
    }))

    // Upstream: receipts for this lot number
    const receiptLines = await db.goodsReceiptLine.findMany({
      where: { lotNumber },
      include: {
        receipt: {
          include: {
            supplier: { select: { id: true, name: true } },
            branch: { select: { id: true, name: true } },
          },
        },
      },
    })

    const upstream = receiptLines.map((l) => ({
      receiptId: l.receiptId,
      docNumber: l.receipt.docNumber,
      supplierName: l.receipt.supplier.name,
      branchName: l.receipt.branch.name,
      receivedDate: l.receipt.receivedDate.toISOString().split('T')[0],
      qty: l.qty.toString(),
      unitCost: l.unitCost.toString(),
    }))

    // Downstream: issue lines for this lot
    const issueLines = await db.stockIssueLine.findMany({
      where: { lotId: lot.id },
      include: {
        issue: {
          include: { branch: { select: { id: true, name: true } } },
        },
      },
    })

    const downstream = issueLines.map((l) => ({
      issueId: l.issueId,
      docNumber: l.issue.docNumber,
      branchName: l.issue.branch.name,
      occurredAt: l.issue.occurredAt.toISOString(),
      qty: l.qty.toString(),
      status: l.issue.status,
    }))

    return ok({
      lot: {
        id: lot.id,
        lotNumber: lot.lotNumber,
        status: lot.status,
        expiryDate: lot.expiryDate.toISOString().split('T')[0],
        supplierId: lot.supplierId,
        supplierName: lot.supplier?.name ?? null,
        item: lot.item,
      },
      upstream,
      current,
      downstream,
    })
  } catch (e) {
    return err(e)
  }
}
