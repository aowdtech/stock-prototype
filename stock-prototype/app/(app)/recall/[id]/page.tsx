import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect, notFound } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { formatDate, formatDateTime } from '@/lib/format'
import { Badge } from '@/components/ui/badge'
import { ResolveForm } from './resolve-form'

export const metadata: Metadata = { title: 'Recall Detail — WIND CLINIC Stock' }

const STATUS_STYLES: Record<string, string> = {
  INVESTIGATING: 'text-amber-700 border-amber-200 bg-amber-50',
  ACTIVE: 'text-red-700 border-red-200 bg-red-50',
  RESOLVED: 'text-green-700 border-green-200 bg-green-50',
  CANCELLED: 'text-gray-400 border-gray-200 bg-gray-50',
}

interface Props {
  params: Promise<{ id: string }>
}

export default async function RecallDetailPage({ params }: Props) {
  const session = await getSession()
  if (session.user.role !== 'BRANCH_MANAGER') redirect('/recall')

  const { id } = await params

  const recall = await db.recall.findUnique({
    where: { id },
    include: {
      traces: {
        include: {
          lot: {
            include: {
              supplier: { select: { name: true } },
            },
          },
        },
      },
    },
  })

  if (!recall) notFound()

  const [item, creator, resolver] = await Promise.all([
    db.item.findUnique({
      where: { id: recall.affectedItemId },
      select: { id: true, sku: true, name: true, baseUom: true },
    }),
    db.user.findUnique({
      where: { id: recall.createdById },
      select: { fullName: true },
    }),
    recall.resolvedById
      ? db.user.findUnique({
          where: { id: recall.resolvedById },
          select: { fullName: true },
        })
      : Promise.resolve(null),
  ])

  // Upstream receipts
  const lotNumbers = recall.affectedLotNumbers.split(',').map((l) => l.trim())
  const receiptLines = await db.goodsReceiptLine.findMany({
    where: { lotNumber: { in: lotNumbers } },
    include: {
      receipt: {
        include: {
          supplier: { select: { name: true } },
          branch: { select: { name: true } },
        },
      },
    },
  })

  // Downstream issues (for all affected lot IDs)
  const lotIds = recall.traces.map((t) => t.lotId)
  const issueLines = await db.stockIssueLine.findMany({
    where: { lotId: { in: lotIds } },
    include: {
      issue: {
        include: { branch: { select: { name: true } } },
      },
    },
  })

  // Per-branch current stock for affected lots
  const stockPositions = await db.stockOnHand.findMany({
    where: { lotId: { in: lotIds } },
    include: { branch: { select: { id: true, name: true } } },
  })

  const stockByLotBranch = new Map<string, Decimal>()
  for (const pos of stockPositions) {
    if (!pos.lotId) continue
    const key = `${pos.lotId}:${pos.branchId}`
    const prev = stockByLotBranch.get(key) ?? new Decimal(0)
    stockByLotBranch.set(key, prev.plus(new Decimal(pos.qtyOnHand.toString())))
  }

  const canResolve = recall.status === 'ACTIVE' || recall.status === 'INVESTIGATING'

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex items-start gap-2">
        <Link href="/recall" className="mt-0.5 text-muted-foreground hover:text-foreground">
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-medium text-blue-600">{recall.docNumber}</span>
            <Badge variant="outline" className={STATUS_STYLES[recall.status] ?? ''}>
              {recall.status}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Initiated {formatDateTime(recall.initiatedAt)} by {creator?.fullName ?? '-'}
          </p>
        </div>
        {canResolve && <ResolveForm recallId={recall.id} />}
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-md border p-3">
          <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Item</p>
          <p className="text-sm font-medium mt-1 truncate">{item?.name ?? '-'}</p>
          <p className="text-[10px] text-muted-foreground font-mono">{item?.sku}</p>
        </div>
        <div className="rounded-md border p-3">
          <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Affected Lots</p>
          <p className="text-lg font-semibold mt-1">{lotNumbers.length}</p>
        </div>
        <div className="rounded-md border p-3">
          <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Branches Affected</p>
          <p className="text-lg font-semibold mt-1">
            {new Set(recall.traces.map((t) => t.branchId)).size}
          </p>
        </div>
        <div className="rounded-md border p-3">
          <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Source</p>
          <p className="text-sm font-medium mt-1">{recall.source}</p>
        </div>
      </div>

      {/* Reason */}
      <div className="rounded-md border p-4 space-y-1">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Reason</p>
        <p className="text-sm">{recall.reason}</p>
      </div>

      {/* Resolution */}
      {recall.resolvedAt && (
        <div className="rounded-md border border-green-200 bg-green-50 p-4 space-y-1">
          <p className="text-xs font-medium text-green-800">Resolved</p>
          <p className="text-xs text-green-700">
            {formatDateTime(recall.resolvedAt)} by {resolver?.fullName ?? '-'}
          </p>
          {recall.resolutionNote && (
            <p className="text-sm text-green-900 mt-1">{recall.resolutionNote}</p>
          )}
        </div>
      )}

      {/* Lot Trace — per branch */}
      <div className="space-y-2">
        <h2 className="text-sm font-medium">Lot Trace — Current Stock by Branch</h2>
        <div className="rounded-md border">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b bg-muted/30">
                <th className="text-left px-3 py-2 font-medium">Lot #</th>
                <th className="text-left px-3 py-2 font-medium">Expiry</th>
                <th className="text-left px-3 py-2 font-medium">Supplier</th>
                <th className="text-left px-3 py-2 font-medium">Branch</th>
                <th className="text-right px-3 py-2 font-medium">Qty Affected</th>
                <th className="text-right px-3 py-2 font-medium">Currently On Hand</th>
              </tr>
            </thead>
            <tbody>
              {recall.traces.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">
                    No stock positions found for recalled lots
                  </td>
                </tr>
              ) : (
                recall.traces.map((trace) => {
                  const currentQty = stockByLotBranch.get(`${trace.lotId}:${trace.branchId}`) ?? new Decimal(0)
                  const branchName = stockPositions
                    .find((s) => s.branchId === trace.branchId)
                    ?.branch.name ?? trace.branchId
                  return (
                    <tr key={trace.id} className="border-b last:border-0 hover:bg-muted/10">
                      <td className="px-3 py-2 font-mono font-medium">{trace.lot.lotNumber}</td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {formatDate(trace.lot.expiryDate)}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {trace.lot.supplier?.name ?? '-'}
                      </td>
                      <td className="px-3 py-2">{branchName}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {new Decimal(trace.qtyAffected.toString()).toFixed(0)}
                      </td>
                      <td className={`px-3 py-2 text-right tabular-nums font-medium ${currentQty.gt(0) ? 'text-amber-700' : 'text-muted-foreground'}`}>
                        {currentQty.toFixed(0)}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Upstream — receipts */}
      <div className="space-y-2">
        <h2 className="text-sm font-medium">Upstream — Goods Receipts</h2>
        {receiptLines.length === 0 ? (
          <p className="text-xs text-muted-foreground">No receipts found for these lot numbers.</p>
        ) : (
          <div className="rounded-md border">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b bg-muted/30">
                  <th className="text-left px-3 py-2 font-medium">Receipt #</th>
                  <th className="text-left px-3 py-2 font-medium">Supplier</th>
                  <th className="text-left px-3 py-2 font-medium">Branch</th>
                  <th className="text-left px-3 py-2 font-medium">Date</th>
                  <th className="text-right px-3 py-2 font-medium">Qty Received</th>
                </tr>
              </thead>
              <tbody>
                {receiptLines.map((line, i) => (
                  <tr key={i} className="border-b last:border-0 hover:bg-muted/10">
                    <td className="px-3 py-2 font-mono text-[11px] text-blue-600">
                      <Link href={`/movements/receipts/${line.receiptId}`} className="hover:underline">
                        {line.receipt.docNumber}
                      </Link>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{line.receipt.supplier.name}</td>
                    <td className="px-3 py-2 text-muted-foreground">{line.receipt.branch.name}</td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {formatDate(line.receipt.receivedDate)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {new Decimal(line.qty.toString()).toFixed(0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Downstream — issues */}
      <div className="space-y-2">
        <h2 className="text-sm font-medium">Downstream — Stock Issues</h2>
        {issueLines.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No stock issues found for these lots.
          </p>
        ) : (
          <div className="rounded-md border">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b bg-muted/30">
                  <th className="text-left px-3 py-2 font-medium">Issue #</th>
                  <th className="text-left px-3 py-2 font-medium">Branch</th>
                  <th className="text-left px-3 py-2 font-medium">Date</th>
                  <th className="text-right px-3 py-2 font-medium">Qty Issued</th>
                </tr>
              </thead>
              <tbody>
                {issueLines.map((line, i) => (
                  <tr key={i} className="border-b last:border-0 hover:bg-muted/10">
                    <td className="px-3 py-2 font-mono text-[11px] text-blue-600">
                      <Link href={`/movements/issues/${line.issueId}`} className="hover:underline">
                        {line.issue.docNumber}
                      </Link>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{line.issue.branch.name}</td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {formatDateTime(line.issue.occurredAt)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-amber-700 font-medium">
                      {new Decimal(line.qty.toString()).toFixed(0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
