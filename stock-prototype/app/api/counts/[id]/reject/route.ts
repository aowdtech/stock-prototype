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
      throw new AuthorizationError('Only managers can reject count sessions')
    }

    const { id } = await params
    const body = await req.json().catch(() => ({}))
    const decisionNote: string | undefined = body.decisionNote

    if (!decisionNote || decisionNote.trim().length < 3) {
      throw new ValidationError('Rejection reason is required')
    }

    const result = await db.$transaction(async (tx) => {
      const cs = await tx.countSession.findUnique({
        where: { id },
        include: { approval: true },
      })

      if (!cs) throw new NotFoundError('Count session not found')
      if (cs.status !== 'PENDING_APPROVAL') {
        throw new BusinessRuleError('Count session is not pending approval')
      }
      if (!cs.approval) throw new BusinessRuleError('No approval record')
      if (cs.approval.requestedById === session.user.id) {
        throw new AuthorizationError('Cannot reject own submission')
      }

      await tx.approval.update({
        where: { id: cs.approval.id },
        data: {
          status: 'REJECTED',
          approvedById: session.user.id,
          decidedAt: new Date(),
          decisionNote,
        },
      })

      return tx.countSession.update({
        where: { id },
        data: { status: 'IN_PROGRESS' },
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
