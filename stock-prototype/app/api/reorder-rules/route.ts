import { type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { AuthorizationError } from '@/lib/errors'

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    if (session.user.role !== 'BRANCH_MANAGER') throw new AuthorizationError('Manager only')

    const sp = req.nextUrl.searchParams
    const branchId = sp.get('branchId') ?? undefined
    const itemId = sp.get('itemId') ?? undefined
    const page = Math.max(1, parseInt(sp.get('page') ?? '1'))
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get('pageSize') ?? '50')))

    const [rules, total] = await Promise.all([
      db.reorderRule.findMany({
        where: {
          ...(branchId ? { branchId } : {}),
          ...(itemId ? { itemId } : {}),
          isActive: true,
        },
        include: {
          item: { include: { category: true } },
          branch: true,
        },
        orderBy: [{ branch: { code: 'asc' } }, { item: { sku: 'asc' } }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.reorderRule.count({
        where: {
          ...(branchId ? { branchId } : {}),
          ...(itemId ? { itemId } : {}),
          isActive: true,
        },
      }),
    ])

    const mapped = rules.map((r) => ({
      id: r.id,
      itemId: r.itemId,
      itemSku: r.item.sku,
      itemName: r.item.name,
      categoryName: r.item.category.name,
      branchId: r.branchId,
      branchName: r.branch.name,
      strategy: r.strategy,
      minLevel: r.minLevel.toString(),
      maxLevel: r.maxLevel.toString(),
      reorderPoint: r.reorderPoint.toString(),
      safetyStock: r.safetyStock.toString(),
      leadTimeDays: r.leadTimeDays,
      isActive: r.isActive,
    }))

    return ok({ rules: mapped, total, page, pageSize })
  } catch (e) {
    return err(e)
  }
}
