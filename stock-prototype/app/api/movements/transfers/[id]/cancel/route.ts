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

    const transfer = await db.transfer.findUnique({ where: { id } })
    if (!transfer) throw new NotFoundError('Transfer not found')

    if (!['DRAFT'].includes(transfer.status)) {
      throw new BusinessRuleError('Only DRAFT transfers can be cancelled')
    }

    if (
      session.user.role === 'STOCK_OFFICER' &&
      transfer.sourceBranchId !== session.user.branchId
    ) {
      throw new NotFoundError('Transfer not found')
    }

    const result = await db.transfer.update({
      where: { id },
      data: { status: 'CANCELLED' },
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
