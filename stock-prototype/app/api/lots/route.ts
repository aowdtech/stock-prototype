import { type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { branchScope } from '@/lib/scope'
import { daysToExpiry, lotSeverity } from '@/lib/stock'

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    const sp = req.nextUrl.searchParams
    const branchId = branchScope(session, sp.get('branchId') ?? undefined)
    const q = sp.get('q') ?? undefined
    const severity = sp.get('severity') ?? undefined
    const itemId = sp.get('itemId') ?? undefined
    const status = sp.get('status') ?? undefined
    const sort = sp.get('sort') ?? 'expiry-asc'
    const page = Math.max(1, parseInt(sp.get('page') ?? '1'))
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get('pageSize') ?? '25')))

    const lots = await db.lot.findMany({
      where: {
        status: status ? { equals: status as never } : { notIn: ['DEPLETED'] },
        ...(itemId ? { itemId } : {}),
        ...(q
          ? {
              OR: [
                { lotNumber: { contains: q } },
                { item: { name: { contains: q } } },
                { item: { sku: { contains: q } } },
              ],
            }
          : {}),
        stockOnHand: branchId
          ? { some: { branchId, qtyOnHand: { gt: 0 } } }
          : { some: { qtyOnHand: { gt: 0 } } },
      },
      include: {
        item: { include: { category: true } },
        supplier: true,
        stockOnHand: {
          where: branchId
            ? { branchId, qtyOnHand: { gt: 0 } }
            : { qtyOnHand: { gt: 0 } },
          include: { branch: true, zone: true },
        },
      },
      orderBy: sort === 'expiry-asc' ? { expiryDate: 'asc' } : { expiryDate: 'desc' },
    })

    const mapped = lots.map((lot) => {
      const days = daysToExpiry(lot.expiryDate)
      const sev = lotSeverity(days)
      const totalQty = lot.stockOnHand.reduce(
        (sum, s) => sum + parseFloat(s.qtyOnHand.toString()),
        0,
      )

      return {
        id: lot.id,
        lotNumber: lot.lotNumber,
        itemId: lot.itemId,
        itemName: lot.item.name,
        itemSku: lot.item.sku,
        categoryName: lot.item.category.name,
        supplierName: lot.supplier?.name ?? null,
        manufactureDate: lot.manufactureDate?.toISOString() ?? null,
        expiryDate: lot.expiryDate.toISOString(),
        daysToExpiry: days,
        severity: sev,
        status: lot.status,
        qtyOnHand: totalQty.toFixed(4),
        locations: lot.stockOnHand.map((s) => ({
          branchId: s.branchId,
          branchName: s.branch.name,
          zoneCode: s.zone?.code ?? null,
          qty: s.qtyOnHand.toString(),
        })),
      }
    })

    const filtered = severity ? mapped.filter((l) => l.severity === severity) : mapped

    const total = filtered.length
    const paged = filtered.slice((page - 1) * pageSize, page * pageSize)

    // Severity counts for the stat row
    const counts = {
      expired: mapped.filter((l) => l.severity === 'expired').length,
      critical: mapped.filter((l) => l.severity === 'critical').length,
      warning: mapped.filter((l) => l.severity === 'warning').length,
      healthy: mapped.filter((l) => l.severity === 'healthy').length,
    }

    return ok({ lots: paged, total, page, pageSize, counts })
  } catch (e) {
    return err(e)
  }
}
