import { type NextRequest } from 'next/server'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { branchScope } from '@/lib/scope'

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    const sp = req.nextUrl.searchParams
    const branchId = branchScope(session, sp.get('branchId') ?? undefined)

    const rules = await db.reorderRule.findMany({
      where: {
        isActive: true,
        ...(branchId ? { branchId } : {}),
      },
      include: {
        item: true,
        branch: true,
      },
    })

    const stockMap = new Map<string, Decimal>()
    const stockRows = await db.stockOnHand.findMany({
      where: {
        ...(branchId ? { branchId } : {}),
        item: { isActive: true, deletedAt: null },
      },
    })
    for (const row of stockRows) {
      const key = `${row.itemId}:${row.branchId}`
      const existing = stockMap.get(key) ?? new Decimal(0)
      const qty = new Decimal(row.qtyOnHand.toString()).minus(new Decimal(row.qtyReserved.toString()))
      stockMap.set(key, existing.plus(qty))
    }

    const lowItems = rules
      .map((rule) => {
        const key = `${rule.itemId}:${rule.branchId}`
        const qtyAvailable = stockMap.get(key) ?? new Decimal(0)
        const rop = new Decimal(rule.reorderPoint.toString())
        if (qtyAvailable.gte(rop)) return null
        const suggestedQty = new Decimal(rule.maxLevel.toString()).minus(qtyAvailable)
        return {
          itemId: rule.itemId,
          sku: rule.item.sku,
          name: rule.item.name,
          branchId: rule.branchId,
          branchName: rule.branch.name,
          qtyAvailable: qtyAvailable.toFixed(4),
          reorderPoint: rop.toFixed(4),
          minLevel: rule.minLevel.toString(),
          maxLevel: rule.maxLevel.toString(),
          suggestedQty: suggestedQty.toFixed(4),
          leadTimeDays: rule.leadTimeDays,
        }
      })
      .filter(Boolean)

    return ok({ items: lowItems, total: lowItems.length })
  } catch (e) {
    return err(e)
  }
}
