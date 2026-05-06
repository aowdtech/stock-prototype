import { cookies } from 'next/headers'
import { AuthorizationError } from './errors'

export type UserRole = 'STOCK_OFFICER' | 'BRANCH_MANAGER'

export interface Session {
  user: {
    id: string
    email: string
    fullName: string
    role: UserRole
    branchId: string
    branchCode: string
    branchName: string
  }
}

const COOKIE_NAME = 'wind_stock_session'

export async function getSession(): Promise<Session> {
  const cookieStore = await cookies()
  const cookie = cookieStore.get(COOKIE_NAME)
  if (!cookie?.value) throw new AuthorizationError('Not authenticated')
  try {
    const parsed = JSON.parse(cookie.value) as Session
    if (!parsed?.user?.id) throw new AuthorizationError('Invalid session')
    return parsed
  } catch {
    throw new AuthorizationError('Invalid session')
  }
}

export async function getSessionOrNull(): Promise<Session | null> {
  try {
    return await getSession()
  } catch {
    return null
  }
}

export function serializeSession(session: Session): string {
  return JSON.stringify(session)
}

export { COOKIE_NAME }
