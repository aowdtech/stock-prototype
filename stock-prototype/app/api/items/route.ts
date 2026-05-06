import { type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    const sp = req.nextUrl.searchParams
    const q = sp.get('q') ?? undefined
    const categoryId = sp.get('categoryId') ?? undefined
    const isActive = sp.get('isActive') !== 'false'
    const lotTrackedOnly = sp.get('lotTrackedOnly') === 'true'
    const page = Math.max(1, parseInt(sp.get('page') ?? '1'))
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get('pageSize') ?? '25')))

    const canViewCost = session.user.role === 'BRANCH_MANAGER'

    const [items, total] = await Promise.all([
      db.item.findMany({
        where: {
          isActive,
          deletedAt: null,
          ...(categoryId ? { categoryId } : {}),
          ...(lotTrackedOnly ? { trackingMode: { not: 'NONE' } } : {}),
          ...(q
            ? {
                OR: [
                  { name: { contains: q } },
                  { sku: { contains: q } },
                  { brand: { contains: q } },
                ],
              }
            : {}),
        },
        include: { category: true },
        orderBy: { sku: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.item.count({
        where: {
          isActive,
          deletedAt: null,
          ...(categoryId ? { categoryId } : {}),
          ...(lotTrackedOnly ? { trackingMode: { not: 'NONE' } } : {}),
          ...(q
            ? {
                OR: [
                  { name: { contains: q } },
                  { sku: { contains: q } },
                  { brand: { contains: q } },
                ],
              }
            : {}),
        },
      }),
    ])

    const data = items.map((item) => ({
      id: item.id,
      sku: item.sku,
      name: item.name,
      brand: item.brand,
      categoryId: item.categoryId,
      categoryName: item.category.name,
      trackingMode: item.trackingMode,
      baseUom: item.baseUom,
      isColdChain: item.isColdChain,
      isControlled: item.isControlled,
      isActive: item.isActive,
      ...(canViewCost ? { lastCost: item.lastCost.toString() } : {}),
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    }))

    return ok({ items: data, total, page, pageSize })
  } catch (e) {
    return err(e)
  }
}
