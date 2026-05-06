import { type NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { AuthorizationError } from '@/lib/errors'
import { createRecall } from '@/lib/stock/recall'

const CreateRecallSchema = z.object({
  affectedItemId: z.string().min(1),
  affectedLotNumbers: z.array(z.string().min(1)).min(1),
  reason: z.string().min(10, 'Reason must be at least 10 characters'),
  source: z.string().min(1, 'Source is required'),
})

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    if (session.user.role !== 'BRANCH_MANAGER') throw new AuthorizationError('Manager only')

    const sp = req.nextUrl.searchParams
    const status = sp.get('status') ?? undefined
    const page = Math.max(1, parseInt(sp.get('page') ?? '1'))
    const pageSize = 25

    const where = {
      ...(status ? { status: status as never } : {}),
    }

    const [recalls, total] = await Promise.all([
      db.recall.findMany({
        where,
        include: {
          traces: { select: { id: true, branchId: true, qtyAffected: true } },
        },
        orderBy: { initiatedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.recall.count({ where }),
    ])

    // Fetch item names for recall list
    const itemIds = [...new Set(recalls.map((r) => r.affectedItemId))]
    const items = await db.item.findMany({
      where: { id: { in: itemIds } },
      select: { id: true, sku: true, name: true },
    })
    const itemMap = new Map(items.map((i) => [i.id, i]))

    const mapped = recalls.map((r) => {
      const item = itemMap.get(r.affectedItemId)
      return {
        id: r.id,
        docNumber: r.docNumber,
        status: r.status,
        initiatedAt: r.initiatedAt.toISOString(),
        resolvedAt: r.resolvedAt?.toISOString() ?? null,
        reason: r.reason,
        source: r.source,
        itemSku: item?.sku ?? '',
        itemName: item?.name ?? '',
        affectedLotNumbers: r.affectedLotNumbers,
        branchCount: new Set(r.traces.map((t) => t.branchId)).size,
      }
    })

    return ok({ recalls: mapped, total, page, pageSize })
  } catch (e) {
    return err(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession()
    if (session.user.role !== 'BRANCH_MANAGER') throw new AuthorizationError('Manager only')

    const body = await req.json()
    const parsed = CreateRecallSchema.safeParse(body)
    if (!parsed.success) {
      return err({ name: 'ValidationError', message: parsed.error.issues[0].message, statusCode: 400 })
    }

    const recall = await createRecall(parsed.data, session)
    return ok({ id: recall.id, docNumber: recall.docNumber }, 201)
  } catch (e) {
    return err(e)
  }
}
