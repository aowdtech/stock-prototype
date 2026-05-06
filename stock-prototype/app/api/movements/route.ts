import { type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { branchScope } from '@/lib/scope'

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    const sp = req.nextUrl.searchParams

    const branchId = branchScope(session, sp.get('branchId') ?? undefined)
    const itemId = sp.get('itemId') ?? undefined
    const types = sp.get('type')?.split(',').filter(Boolean) ?? []
    const from = sp.get('from') ? new Date(sp.get('from')!) : undefined
    const to = sp.get('to') ? new Date(sp.get('to')!) : undefined
    const q = sp.get('q') ?? undefined
    const page = Math.max(1, parseInt(sp.get('page') ?? '1'))
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get('pageSize') ?? '25')))

    const canViewCost = session.user.role === 'BRANCH_MANAGER'

    const where = {
      ...(branchId ? { branchId } : {}),
      ...(itemId ? { itemId } : {}),
      ...(types.length > 0 ? { type: { in: types as never[] } } : {}),
      ...(from || to
        ? {
            occurredAt: {
              ...(from ? { gte: from } : {}),
              ...(to ? { lte: to } : {}),
            },
          }
        : {}),
      ...(q
        ? {
            item: {
              OR: [
                { name: { contains: q } },
                { sku: { contains: q } },
              ],
            },
          }
        : {}),
    }

    const [movements, total] = await Promise.all([
      db.stockMovement.findMany({
        where,
        include: {
          item: true,
          branch: true,
          lot: true,
          createdBy: true,
          goodsReceipt: { select: { docNumber: true } },
          stockIssue: { select: { docNumber: true } },
          transfer: { select: { docNumber: true } },
          adjustment: { select: { docNumber: true } },
        },
        orderBy: { occurredAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.stockMovement.count({ where }),
    ])

    const mapped = movements.map((m) => {
      const docNumber =
        m.goodsReceipt?.docNumber ??
        m.stockIssue?.docNumber ??
        m.transfer?.docNumber ??
        m.adjustment?.docNumber ??
        null
      const docType = m.goodsReceiptId
        ? 'GR'
        : m.stockIssueId
          ? 'SI'
          : m.transferId
            ? 'TR'
            : m.adjustmentId
              ? 'ADJ'
              : '-'

      return {
        id: m.id.toString(),
        type: m.type,
        status: m.status,
        occurredAt: m.occurredAt.toISOString(),
        itemId: m.itemId,
        itemName: m.item.name,
        itemSku: m.item.sku,
        branchId: m.branchId,
        branchName: m.branch.name,
        lotNumber: m.lot?.lotNumber ?? null,
        qtyDelta: m.qtyDelta.toString(),
        ...(canViewCost
          ? {
              unitCost: m.unitCost.toString(),
              totalCost: m.totalCost.toString(),
            }
          : {}),
        docType,
        docNumber,
        createdByName: m.createdBy.fullName,
        notes: m.notes ?? null,
        createdAt: m.createdAt.toISOString(),
      }
    })

    return ok({ movements: mapped, total, page, pageSize })
  } catch (e) {
    return err(e)
  }
}
