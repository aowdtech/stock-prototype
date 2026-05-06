import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'

export async function GET() {
  try {
    const session = await getSession()
    return ok(session.user)
  } catch (error) {
    return err(error)
  }
}
