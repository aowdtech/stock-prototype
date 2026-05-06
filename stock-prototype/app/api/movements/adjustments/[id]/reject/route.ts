import { type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { AuthorizationError, NotFoundError, BusinessRuleError, ValidationError } from '@/lib/errors'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession()
    if (session.user.role !== 'BRANCH_MANAGER') {
      throw new AuthorizationError('Only managers can reject adjustments')
    }

    const { id } = await params
    const body = await req.json().catch(() => ({}))
    const decisionNote: string | undefined = body.decisionNote

    if (!decisionNote || decisionNote.trim().length < 3) {
      throw new ValidationError('Rejection reason is required')
    }

    const result = await db.$transaction(async (tx) => {
      const adj = await tx.adjustment.findUnique({
        where: { id },
        include: { approval: true },
      })

      if (!adj) throw new NotFoundError('Adjustment not found')
      if (adj.status !== 'PENDING_APPROVAL') {
        throw new BusinessRuleError('Adjustment is not pending approval')
      }
      if (!adj.approval) throw new BusinessRuleError('No approval record')
      if (adj.approval.requestedById === session.user.id) {
        throw new AuthorizationError('Cannot reject own adjustment')
      }

      await tx.approval.update({
        where: { id: adj.approval.id },
        data: {
          status: 'REJECTED',
          approvedById: session.user.id,
          decidedAt: new Date(),
          decisionNote,
        },
      })

      return tx.adjustment.update({
        where: { id },
        data: { status: 'REJECTED' },
      })
    })

    return ok({
      id: result.id,
      docNumber: result.docNumber,
      status: result.status,
    })
  } catch (e) {
    return err(e)
  }
}
