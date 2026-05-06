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
    const within = parseInt(sp.get('within') ?? '30')
    const thresholdDate = new Date(Date.now() + within * 86400000)

    const lots = await db.lot.findMany({
      where: {
        expiryDate: { lte: thresholdDate },
        status: { notIn: ['DEPLETED', 'RECALLED'] },
        stockOnHand: branchId
          ? { some: { branchId, qtyOnHand: { gt: 0 } } }
          : { some: { qtyOnHand: { gt: 0 } } },
      },
      include: {
        item: true,
        stockOnHand: {
          where: branchId ? { branchId, qtyOnHand: { gt: 0 } } : { qtyOnHand: { gt: 0 } },
          include: { branch: true },
        },
      },
      orderBy: { expiryDate: 'asc' },
    })

    const mapped = lots.map((lot) => {
      const days = daysToExpiry(lot.expiryDate)
      const sev = lotSeverity(days)
      const totalQty = lot.stockOnHand.reduce(
        (sum, s) => sum + parseFloat(s.qtyOnHand.toString()),
        0,
      )
      const branches = lot.stockOnHand.map((s) => s.branch.name)

      return {
        lotId: lot.id,
        lotNumber: lot.lotNumber,
        itemId: lot.itemId,
        itemName: lot.item.name,
        branchName: branches.join(', '),
        qtyOnHand: totalQty.toFixed(4),
        expiryDate: lot.expiryDate.toISOString(),
        daysToExpiry: days,
        severity: sev,
      }
    })

    return ok({ lots: mapped, total: mapped.length })
  } catch (e) {
    return err(e)
  }
}
