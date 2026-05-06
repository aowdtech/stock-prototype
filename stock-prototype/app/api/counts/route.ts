import { type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { ValidationError } from '@/lib/errors'
import { branchScope } from '@/lib/scope'
import { nextDocNumber } from '@/lib/doc-number'
import { createCountSessionSchema } from '@/lib/schemas/count'

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    const sp = req.nextUrl.searchParams
    const branchId = branchScope(session, sp.get('branchId') ?? undefined)
    const status = sp.get('status') ?? undefined
    const page = Math.max(1, parseInt(sp.get('page') ?? '1'))
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get('pageSize') ?? '25')))

    const where = {
      ...(branchId ? { branchId } : {}),
      ...(status ? { status: status as never } : {}),
    }

    const [sessions, total] = await Promise.all([
      db.countSession.findMany({
        where,
        include: {
          branch: { select: { id: true, name: true } },
          lines: { select: { id: true, needsRecount: true } },
          approval: { select: { status: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.countSession.count({ where }),
    ])

    return ok({
      sessions: sessions.map((s) => ({
        id: s.id,
        docNumber: s.docNumber,
        type: s.type,
        status: s.status,
        branchId: s.branchId,
        branchName: s.branch.name,
        isBlind: s.isBlind,
        scheduledAt: s.scheduledAt,
        startedAt: s.startedAt,
        completedAt: s.completedAt,
        lineCount: s.lines.length,
        recountCount: s.lines.filter((l) => l.needsRecount).length,
        approvalStatus: s.approval?.status ?? null,
        createdAt: s.createdAt,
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
    const parsed = createCountSessionSchema.safeParse(body)
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues.map((i) => i.message).join(', '))
    }

    const input = parsed.data
    branchScope(session, input.branchId)

    const countSession = await db.$transaction(async (tx) => {
      const docNumber = await nextDocNumber(tx, 'CNT')

      const cs = await tx.countSession.create({
        data: {
          docNumber,
          type: input.type,
          status: 'IN_PROGRESS',
          branchId: input.branchId,
          isBlind: input.isBlind,
          scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
          startedAt: new Date(),
          notes: input.notes ?? null,
          zoneFilter: input.zoneFilter ?? null,
          categoryFilter: input.categoryFilter ?? null,
          createdById: session.user.id,
        },
      })

      const sohWhere = {
        branchId: input.branchId,
        qtyOnHand: { gt: 0 },
        ...(input.categoryFilter
          ? { item: { categoryId: input.categoryFilter } }
          : {}),
      }

      const stockPositions = await tx.stockOnHand.findMany({
        where: sohWhere,
        include: { item: true },
      })

      for (const pos of stockPositions) {
        await tx.countLine.create({
          data: {
            sessionId: cs.id,
            itemId: pos.itemId,
            lotId: pos.lotId,
            systemQty: pos.qtyOnHand,
          },
        })
      }

      return tx.countSession.findUniqueOrThrow({
        where: { id: cs.id },
        include: {
          branch: true,
          lines: true,
        },
      })
    })

    return ok(
      {
        id: countSession.id,
        docNumber: countSession.docNumber,
        type: countSession.type,
        status: countSession.status,
        branchId: countSession.branchId,
        branchName: countSession.branch.name,
        isBlind: countSession.isBlind,
        lineCount: countSession.lines.length,
        startedAt: countSession.startedAt,
        createdAt: countSession.createdAt,
      },
      201,
    )
  } catch (e) {
    return err(e)
  }
}
