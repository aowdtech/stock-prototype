import type { Session } from './auth'

export const can = {
  viewCost: (s: Session) => s.user.role === 'BRANCH_MANAGER',
  switchBranch: (s: Session) => s.user.role === 'BRANCH_MANAGER',
  approveIssue: (s: Session, issue: { createdById: string }) =>
    s.user.role === 'BRANCH_MANAGER' && issue.createdById !== s.user.id,
  approveAdjustment: (s: Session, adj: { createdById: string }) =>
    s.user.role === 'BRANCH_MANAGER' && adj.createdById !== s.user.id,
  approveCount: (s: Session, count: { createdById: string }) =>
    s.user.role === 'BRANCH_MANAGER' && count.createdById !== s.user.id,
  manageItems: (s: Session) => s.user.role === 'BRANCH_MANAGER',
  manageReorderRules: (s: Session) => s.user.role === 'BRANCH_MANAGER',
  manageCategories: (s: Session) => s.user.role === 'BRANCH_MANAGER',
  initiateRecall: (s: Session) => s.user.role === 'BRANCH_MANAGER',
  resolveRecall: (s: Session) => s.user.role === 'BRANCH_MANAGER',
  resolveTransferDiscrepancy: (s: Session) => s.user.role === 'BRANCH_MANAGER',
  viewReports: (s: Session) => s.user.role === 'BRANCH_MANAGER',
  viewAccountingExport: (s: Session) => s.user.role === 'BRANCH_MANAGER',
  viewSettings: (s: Session) => s.user.role === 'BRANCH_MANAGER',
  pendingApprovalsCount: (s: Session) => s.user.role === 'BRANCH_MANAGER',
}
