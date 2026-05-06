import { type NextRequest } from 'next/server'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { AuthorizationError, NotFoundError, BusinessRuleError } from '@/lib/errors'
import { postMovement } from '@/lib/post-movement'
import { suggestLotsForIssue } from '@/lib/fefo'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession()
    if (session.user.role !== 'BRANCH_MANAGER') {
      throw new AuthorizationError('Only managers can approve issues')
    }

    const { id } = await params
    const body = await req.json().catch(() => ({}))
    const decisionNote: string | undefined = body.decisionNote

    const result = await db.$transaction(
      async (tx) => {
        const issue = await tx.stockIssue.findUnique({
          where: { id },
          include: { lines: true, approval: true },
        })

        if (!issue) throw new NotFoundError('Issue not found')
        if (issue.status !== 'PENDING_APPROVAL') {
          throw new BusinessRuleError('Issue is not pending approval')
        }
        if (!issue.approval) throw new BusinessRuleError('No approval record found')
        if (issue.approval.requestedById === session.user.id) {
          throw new AuthorizationError('Cannot approve your own request')
        }

        for (const line of issue.lines) {
          const qty = new Decimal(line.qty.toString())
          const lotId = line.lotId

          if (lotId) {
            const soh = await tx.$queryRaw<Array<{ qty_on_hand: string; qty_reserved: string }>>`
              SELECT qty_on_hand, qty_reserved FROM stock_on_hand
              WHERE item_id = ${line.itemId}
                AND branch_id = ${issue.branchId}
                AND lot_id <=> ${lotId}
              FOR UPDATE
            `
            const available =
              soh.length > 0
                ? new Decimal(soh[0].qty_on_hand).minus(new Decimal(soh[0].qty_reserved))
                : new Decimal(0)
            if (available.lt(qty)) {
              throw new BusinessRuleError(
                `Insufficient stock for item ${line.itemId}: need ${qty.toFixed(4)}, have ${available.toFixed(4)}`,
              )
            }
          } else {
            const fefoResult = await suggestLotsForIssue(tx, {
              itemId: line.itemId,
              branchId: issue.branchId,
              qtyNeeded: qty,
            })
            if (fefoResult.shortfall.gt(0)) {
              throw new BusinessRuleError(
                `Insufficient stock for item ${line.itemId}: shortfall of ${fefoResult.shortfall.toFixed(4)}`,
              )
            }
          }
        }

        for (const line of issue.lines) {
          const qty = new Decimal(line.qty.toString())
          const unitCost = new Decimal(line.unitCost.toString())

          await postMovement(tx, {
            type: 'ISSUE',
            itemId: line.itemId,
            branchId: issue.branchId,
            lotId: line.lotId,
            qtyDelta: qty.negated(),
            unitCost,
            occurredAt: issue.occurredAt,
            source: { stockIssueId: issue.id },
            createdById: session.user.id,
          })
        }

        await tx.stockIssue.update({
          where: { id },
          data: { status: 'POSTED' },
        })

        await tx.approval.update({
          where: { id: issue.approval.id },
          data: {
            status: 'APPROVED',
            approvedById: session.user.id,
            decidedAt: new Date(),
            decisionNote: decisionNote ?? null,
          },
        })

        return tx.stockIssue.findUniqueOrThrow({
          where: { id },
          include: { approval: true },
        })
      },
      { isolationLevel: 'Serializable' },
    )

    return ok({
      id: result.id,
      docNumber: result.docNumber,
      status: result.status,
      approvalStatus: result.approval?.status ?? null,
    })
  } catch (e) {
    return err(e)
  }
}
