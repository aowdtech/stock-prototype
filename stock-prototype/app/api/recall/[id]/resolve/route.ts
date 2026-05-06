import { type NextRequest } from 'next/server'
import { z } from 'zod'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { AuthorizationError } from '@/lib/errors'
import { resolveRecall } from '@/lib/stock/recall'

const ResolveSchema = z.object({
  resolutionNote: z.string().min(10, 'Resolution note must be at least 10 characters'),
})

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession()
    if (session.user.role !== 'BRANCH_MANAGER') throw new AuthorizationError('Manager only')

    const { id } = await params
    const body = await req.json()
    const parsed = ResolveSchema.safeParse(body)
    if (!parsed.success) {
      return err({ name: 'ValidationError', message: parsed.error.issues[0].message, statusCode: 400 })
    }

    const recall = await resolveRecall(id, parsed.data.resolutionNote, session)
    return ok({ id: recall.id, status: recall.status })
  } catch (e) {
    return err(e)
  }
}
