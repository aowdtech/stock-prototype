import { type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { AuthorizationError } from '@/lib/errors'

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    if (session.user.role !== 'BRANCH_MANAGER') {
      throw new AuthorizationError('Only managers can view approvals')
    }

    const sp = req.nextUrl.searchParams
    const status = sp.get('status') ?? 'PENDING'
    const subjectType = sp.get('subjectType') ?? undefined
    const page = Math.max(1, parseInt(sp.get('page') ?? '1'))
    const pageSize = Math.min(100, Math.max(1, parseInt(sp.get('pageSize') ?? '25')))

    const where = {
      status: status as 'PENDING' | 'APPROVED' | 'REJECTED',
      ...(subjectType ? { subjectType: subjectType as never } : {}),
    }

    const [approvals, total] = await Promise.all([
      db.approval.findMany({
        where,
        include: {
          requestedBy: { select: { id: true, fullName: true, branchId: true } },
          approvedBy: { select: { id: true, fullName: true } },
          stockIssue: {
            select: {
              id: true,
              docNumber: true,
              branchId: true,
              branch: { select: { name: true } },
              reason: true,
              totalValue: true,
              occurredAt: true,
            },
          },
          adjustment: {
            select: {
              id: true,
              docNumber: true,
              branchId: true,
              branch: { select: { name: true } },
              reason: true,
              occurredAt: true,
            },
          },
          countSession: {
            select: {
              id: true,
              docNumber: true,
              branchId: true,
              branch: { select: { name: true } },
              type: true,
              scheduledAt: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.approval.count({ where }),
    ])

    return ok({
      approvals: approvals.map((a) => ({
        id: a.id,
        subjectType: a.subjectType,
        status: a.status,
        requestedById: a.requestedById,
        requestedByName: a.requestedBy.fullName,
        requestReason: a.requestReason,
        approvedById: a.approvedById,
        approvedByName: a.approvedBy?.fullName ?? null,
        decidedAt: a.decidedAt,
        decisionNote: a.decisionNote,
        createdAt: a.createdAt,
        subject:
          a.stockIssue
            ? {
                id: a.stockIssue.id,
                docNumber: a.stockIssue.docNumber,
                branchId: a.stockIssue.branchId,
                branchName: a.stockIssue.branch.name,
                description: `Issue — ${a.stockIssue.reason}`,
                totalValue: a.stockIssue.totalValue.toString(),
                occurredAt: a.stockIssue.occurredAt,
              }
            : a.adjustment
            ? {
                id: a.adjustment.id,
                docNumber: a.adjustment.docNumber,
                branchId: a.adjustment.branchId,
                branchName: a.adjustment.branch.name,
                description: `Adjustment — ${a.adjustment.reason}`,
                totalValue: null,
                occurredAt: a.adjustment.occurredAt,
              }
            : a.countSession
            ? {
                id: a.countSession.id,
                docNumber: a.countSession.docNumber,
                branchId: a.countSession.branchId,
                branchName: a.countSession.branch.name,
                description: `Count Session — ${a.countSession.type}`,
                totalValue: null,
                occurredAt: a.countSession.scheduledAt,
              }
            : null,
      })),
      total,
      page,
      pageSize,
    })
  } catch (e) {
    return err(e)
  }
}
