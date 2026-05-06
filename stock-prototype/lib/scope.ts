import type { Session } from './auth'
import { AuthorizationError } from './errors'

export function branchScope(session: Session, requestedBranchId?: string): string | undefined {
  if (session.user.role === 'STOCK_OFFICER') {
    if (requestedBranchId && requestedBranchId !== session.user.branchId) {
      throw new AuthorizationError('Cross-branch access denied')
    }
    return session.user.branchId
  }
  return requestedBranchId
}

export function requireBranchScope(session: Session, requestedBranchId?: string): string {
  const branchId = branchScope(session, requestedBranchId)
  if (!branchId) throw new AuthorizationError('Branch context required')
  return branchId
}
