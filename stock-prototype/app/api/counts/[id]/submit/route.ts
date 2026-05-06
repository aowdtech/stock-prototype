import { type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { NotFoundError, BusinessRuleError } from '@/lib/errors'

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession()
    const { id } = await params

    const cs = await db.countSession.findUnique({
      where: { id },
      include: { lines: true },
    })

    if (!cs) throw new NotFoundError('Count session not found')
    if (session.user.role === 'STOCK_OFFICER' && cs.branchId !== session.user.branchId) {
      throw new NotFoundError('Count session not found')
    }
    if (cs.status !== 'IN_PROGRESS') {
      throw new BusinessRuleError('Count session must be IN_PROGRESS to submit')
    }

    const uncounted = cs.lines.filter((l) => l.countedQty === null)
    if (uncounted.length > 0) {
      throw new BusinessRuleError(
        `${uncounted.length} lines have not been counted yet`,
      )
    }

    const result = await db.$transaction(async (tx) => {
      await tx.approval.create({
        data: {
          subjectType: 'COUNT_SESSION',
          countSessionId: id,
          status: 'PENDING',
          requestedById: session.user.id,
          requestReason: `Count session ${cs.docNumber} submitted for approval`,
        },
      })

      return tx.countSession.update({
        where: { id },
        data: { status: 'PENDING_APPROVAL' },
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
