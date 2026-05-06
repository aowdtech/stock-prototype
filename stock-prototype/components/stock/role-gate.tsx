import type { Session, UserRole } from '@/lib/auth'

interface RoleGateProps {
  session: Session
  role: UserRole
  children: React.ReactNode
  fallback?: React.ReactNode
}

export function RoleGate({ session, role, children, fallback = null }: RoleGateProps) {
  if (session.user.role !== role) return <>{fallback}</>
  return <>{children}</>
}
