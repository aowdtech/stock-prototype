import { type NextRequest } from 'next/server'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { ValidationError, BusinessRuleError } from '@/lib/errors'
import { branchScope } from '@/lib/scope'
import { nextDocNumber } from '@/lib/doc-number'
import { postMovement } from '@/lib/post-movement'
import { createReceiptSchema } from '@/lib/schemas/receipt'

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    const sp = req.nextUrl.searchParams
    const branchId = branchScope(session, sp.get('branchId') ?? undefined)
    const supplierId = sp.get('supplierId') ?? undefined
    const q = sp.get('q') ?? undefined
    const from = sp.get('from') ? new Date(sp.get('from')!) : undefined
    const to = sp.get('to') ? new Date(sp.get('to')!) : undefined
    const page = Math.max(1, parseInt(sp.get('page') ?? '1'))
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get('pageSize') ?? '25')))

    const where = {
      ...(branchId ? { branchId } : {}),
      ...(supplierId ? { supplierId } : {}),
      ...(from || to
        ? {
            receivedDate: {
              ...(from ? { gte: from } : {}),
              ...(to ? { lte: to } : {}),
            },
          }
        : {}),
      ...(q
        ? {
            OR: [
              { docNumber: { contains: q } },
              { invoiceNumber: { contains: q } },
              { poReference: { contains: q } },
            ],
          }
        : {}),
    }

    const [receipts, total] = await Promise.all([
      db.goodsReceipt.findMany({
        where,
        include: {
          branch: { select: { id: true, name: true } },
          supplier: { select: { id: true, name: true } },
          lines: { select: { qty: true, unitCost: true, lineTotal: true } },
        },
        orderBy: { receivedDate: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.goodsReceipt.count({ where }),
    ])

    const canViewCost = session.user.role === 'BRANCH_MANAGER'

    return ok({
      receipts: receipts.map((r) => ({
        id: r.id,
        docNumber: r.docNumber,
        status: r.status,
        branchId: r.branchId,
        branchName: r.branch.name,
        supplierId: r.supplierId,
        supplierName: r.supplier.name,
        poReference: r.poReference,
        invoiceNumber: r.invoiceNumber,
        invoiceAmount: canViewCost ? r.invoiceAmount?.toString() : undefined,
        isVatIncluded: r.isVatIncluded,
        vatRate: r.vatRate.toString(),
        receivedDate: r.receivedDate,
        lineCount: r.lines.length,
        totalQty: r.lines
          .reduce((sum, l) => sum.plus(new Decimal(l.qty.toString())), new Decimal(0))
          .toString(),
        totalValue: canViewCost
          ? r.lines
              .reduce((sum, l) => sum.plus(new Decimal(l.lineTotal.toString())), new Decimal(0))
              .toString()
          : undefined,
        createdAt: r.createdAt,
      })),
      total,
      page,
      pageSize,
    })
  } catch (e) {
    return err(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession()
    const body = await req.json()
    const parsed = createReceiptSchema.safeParse(body)
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues.map((i) => i.message).join(', '))
    }

    const input = parsed.data
    branchScope(session, input.branchId)

    const receipt = await db.$transaction(
      async (tx) => {
        const docNumber = await nextDocNumber(tx, 'GR')

        const gr = await tx.goodsReceipt.create({
          data: {
            docNumber,
            status: 'POSTED',
            branchId: input.branchId,
            supplierId: input.supplierId,
            poReference: input.poReference ?? null,
            invoiceNumber: input.invoiceNumber ?? null,
            invoiceAmount: input.invoiceAmount ? new Decimal(input.invoiceAmount) : null,
            isVatIncluded: input.isVatIncluded,
            vatRate: new Decimal(input.vatRate),
            receivedDate: new Date(input.receivedDate),
            notes: input.notes ?? null,
            createdById: session.user.id,
          },
        })

        for (const line of input.lines) {
          const qty = new Decimal(line.qty)
          const unitCost = new Decimal(line.unitCost)
          const lineTotal = qty.times(unitCost)
          const expiryDate = new Date(line.expiryDate)
          const manufactureDate = line.manufactureDate ? new Date(line.manufactureDate) : null

          const existingLot = await tx.lot.findFirst({
            where: { itemId: line.itemId, lotNumber: line.lotNumber },
          })

          if (existingLot) {
            if (existingLot.expiryDate.toISOString().slice(0, 10) !== expiryDate.toISOString().slice(0, 10)) {
              throw new BusinessRuleError(
                `Lot ${line.lotNumber} already exists with different expiry date`,
              )
            }
            await tx.lot.update({
              where: { id: existingLot.id },
              data: { status: 'AVAILABLE' },
            })
          } else {
            await tx.lot.create({
              data: {
                itemId: line.itemId,
                lotNumber: line.lotNumber,
                manufactureDate,
                expiryDate,
                receivedCost: unitCost,
                supplierId: input.supplierId,
                status: 'AVAILABLE',
              },
            })
          }

          const lot = await tx.lot.findFirstOrThrow({
            where: { itemId: line.itemId, lotNumber: line.lotNumber },
          })

          await tx.goodsReceiptLine.create({
            data: {
              receiptId: gr.id,
              itemId: line.itemId,
              lotNumber: line.lotNumber,
              manufactureDate,
              expiryDate,
              qty,
              unitCost,
              lineTotal,
              notes: line.notes ?? null,
            },
          })

          await postMovement(tx, {
            type: 'RECEIPT',
            itemId: line.itemId,
            branchId: input.branchId,
            lotId: lot.id,
            qtyDelta: qty,
            unitCost,
            occurredAt: new Date(input.receivedDate),
            source: { goodsReceiptId: gr.id },
            createdById: session.user.id,
            notes: line.notes,
          })
        }

        return tx.goodsReceipt.findUniqueOrThrow({
          where: { id: gr.id },
          include: {
            branch: true,
            supplier: true,
            lines: {
              include: { receipt: { select: { docNumber: true } } },
            },
          },
        })
      },
      { isolationLevel: 'Serializable' },
    )

    return ok(
      {
        id: receipt.id,
        docNumber: receipt.docNumber,
        status: receipt.status,
        branchId: receipt.branchId,
        branchName: receipt.branch.name,
        supplierId: receipt.supplierId,
        supplierName: receipt.supplier.name,
        poReference: receipt.poReference,
        invoiceNumber: receipt.invoiceNumber,
        invoiceAmount: receipt.invoiceAmount?.toString(),
        isVatIncluded: receipt.isVatIncluded,
        vatRate: receipt.vatRate.toString(),
        receivedDate: receipt.receivedDate,
        notes: receipt.notes,
        lineCount: receipt.lines.length,
        totalValue: receipt.lines
          .reduce((sum, l) => sum.plus(new Decimal(l.lineTotal.toString())), new Decimal(0))
          .toString(),
        createdAt: receipt.createdAt,
      },
      201,
    )
  } catch (e) {
    return err(e)
  }
}
