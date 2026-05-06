import type { Prisma } from '@prisma/client'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { nextDocNumber } from '@/lib/doc-number'
import { AuthorizationError, BusinessRuleError, NotFoundError } from '@/lib/errors'
import type { Session } from '@/lib/auth'

export interface CreateRecallInput {
  affectedItemId: string
  affectedLotNumbers: string[] // array of lot numbers
  reason: string
  source: string
}

export async function createRecall(input: CreateRecallInput, session: Session) {
  if (session.user.role !== 'BRANCH_MANAGER') {
    throw new AuthorizationError('Only managers can initiate recalls')
  }

  const { affectedItemId, affectedLotNumbers, reason, source } = input

  if (affectedLotNumbers.length === 0) {
    throw new BusinessRuleError('At least one lot number is required')
  }

  // Resolve lot IDs from lot numbers
  const lots = await db.lot.findMany({
    where: {
      itemId: affectedItemId,
      lotNumber: { in: affectedLotNumbers },
      status: { not: 'RECALLED' },
    },
  })

  if (lots.length === 0) {
    throw new BusinessRuleError('No valid lots found for the given lot numbers')
  }

  const lotIds = lots.map((l) => l.id)

  // Find all stock positions for these lots across branches
  const stockPositions = await db.stockOnHand.findMany({
    where: { lotId: { in: lotIds } },
    include: { branch: { select: { id: true, name: true } } },
  })

  return db.$transaction(
    async (tx) => {
      const docNumber = await nextDocNumber(tx as unknown as Prisma.TransactionClient, 'RCL')

      const recall = await (tx as unknown as Prisma.TransactionClient).recall.create({
        data: {
          docNumber,
          status: 'ACTIVE',
          reason,
          source,
          affectedItemId,
          affectedLotNumbers: affectedLotNumbers.join(','),
          createdById: session.user.id,
        },
      })

      // Mark all affected lots as RECALLED
      await (tx as unknown as Prisma.TransactionClient).lot.updateMany({
        where: { id: { in: lotIds } },
        data: { status: 'RECALLED' },
      })

      // Group stock positions by lot+branch, sum qtys
      type Key = `${string}:${string}`
      const traceMap = new Map<
        Key,
        { lotId: string; branchId: string; qtyAffected: Decimal }
      >()

      for (const pos of stockPositions) {
        if (!pos.lotId) continue
        const key: Key = `${pos.lotId}:${pos.branchId}`
        const existing = traceMap.get(key)
        const qty = new Decimal(pos.qtyOnHand.toString())
        if (existing) {
          existing.qtyAffected = existing.qtyAffected.plus(qty)
        } else {
          traceMap.set(key, { lotId: pos.lotId, branchId: pos.branchId, qtyAffected: qty })
        }
      }

      // Create RecallTrace records
      if (traceMap.size > 0) {
        await (tx as unknown as Prisma.TransactionClient).recallTrace.createMany({
          data: Array.from(traceMap.values()).map((t) => ({
            recallId: recall.id,
            lotId: t.lotId,
            branchId: t.branchId,
            qtyAffected: t.qtyAffected,
            qtyHeld: t.qtyAffected,
            qtyConsumed: new Decimal(0),
          })),
        })
      }

      return recall
    },
    { isolationLevel: 'Serializable' },
  )
}

export async function resolveRecall(
  recallId: string,
  resolutionNote: string,
  session: Session,
) {
  if (session.user.role !== 'BRANCH_MANAGER') {
    throw new AuthorizationError('Only managers can resolve recalls')
  }

  const recall = await db.recall.findUnique({ where: { id: recallId } })
  if (!recall) throw new NotFoundError('Recall not found')
  if (recall.status === 'RESOLVED') {
    throw new BusinessRuleError('Recall is already resolved')
  }
  if (recall.status === 'CANCELLED') {
    throw new BusinessRuleError('Cannot resolve a cancelled recall')
  }

  return db.recall.update({
    where: { id: recallId },
    data: {
      status: 'RESOLVED',
      resolvedAt: new Date(),
      resolvedById: session.user.id,
      resolutionNote,
    },
  })
}
