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
      throw new AuthorizationError('Only managers can reject issues')
    }

    const { id } = await params
    const body = await req.json().catch(() => ({}))
    const decisionNote: string | undefined = body.decisionNote

    if (!decisionNote || decisionNote.trim().length < 3) {
      throw new ValidationError('Rejection reason is required')
    }

    const result = await db.$transaction(async (tx) => {
      const issue = await tx.stockIssue.findUnique({
        where: { id },
        include: { approval: true },
      })

      if (!issue) throw new NotFoundError('Issue not found')
      if (issue.status !== 'PENDING_APPROVAL') {
        throw new BusinessRuleError('Issue is not pending approval')
      }
      if (!issue.approval) throw new BusinessRuleError('No approval record found')
      if (issue.approval.requestedById === session.user.id) {
        throw new AuthorizationError('Cannot reject your own request')
      }

      await tx.stockIssue.update({
        where: { id },
        data: { status: 'REJECTED' },
      })

      await tx.approval.update({
        where: { id: issue.approval.id },
        data: {
          status: 'REJECTED',
          approvedById: session.user.id,
          decidedAt: new Date(),
          decisionNote: decisionNote,
        },
      })

      return tx.stockIssue.findUniqueOrThrow({
        where: { id },
        include: { approval: true },
      })
    })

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
