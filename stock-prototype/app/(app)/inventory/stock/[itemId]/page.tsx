import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { branchScope } from '@/lib/scope'
import { formatMoney, formatQty, formatDate, formatDateTime } from '@/lib/format'
import { daysToExpiry } from '@/lib/stock'
import { MovementTypeBadge } from '@/components/stock/movement-type-badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { ArrowLeft } from 'lucide-react'

export async function generateMetadata({ params }: { params: Promise<{ itemId: string }> }) {
  const { itemId } = await params
  const item = await db.item.findUnique({ where: { id: itemId }, select: { name: true } })
  return { title: item?.name ?? 'Item Detail' } satisfies Metadata
}

export default async function ItemDetailPage({
  params,
}: {
  params: Promise<{ itemId: string }>
}) {
  const { itemId } = await params
  const session = await getSession()
  const isManager = session.user.role === 'BRANCH_MANAGER'
  const branchId = branchScope(session)
  const canViewCost = isManager

  const item = await db.item.findUnique({
    where: { id: itemId },
    include: { category: true },
  })
  if (!item || item.deletedAt) notFound()

  const [stockRows, recentMovements, reorderRules] = await Promise.all([
    db.stockOnHand.findMany({
      where: {
        itemId,
        ...(branchId ? { branchId } : {}),
        qtyOnHand: { gt: 0 },
      },
      include: { branch: true, lot: true, zone: true },
      orderBy: { branch: { code: 'asc' } },
    }),
    db.stockMovement.findMany({
      where: {
        itemId,
        ...(branchId ? { branchId } : {}),
      },
      include: {
        branch: true,
        lot: true,
        createdBy: true,
        goodsReceipt: { select: { docNumber: true } },
        stockIssue: { select: { docNumber: true } },
        transfer: { select: { docNumber: true } },
        adjustment: { select: { docNumber: true } },
      },
      orderBy: { occurredAt: 'desc' },
      take: 20,
    }),
    isManager
      ? db.reorderRule.findMany({ where: { itemId }, include: { branch: true } })
      : Promise.resolve([]),
  ])

  // Group by branch
  type BranchGroup = {
    branchId: string
    branchName: string
    qtyOnHand: Decimal
    qtyReserved: Decimal
    qtyAvailable: Decimal
    avgCost: Decimal
  }
  const branchMap = new Map<string, BranchGroup>()
  for (const row of stockRows) {
    const existing = branchMap.get(row.branchId)
    const qty = new Decimal(row.qtyOnHand.toString())
    const res = new Decimal(row.qtyReserved.toString())
    if (existing) {
      existing.qtyOnHand = existing.qtyOnHand.plus(qty)
      existing.qtyReserved = existing.qtyReserved.plus(res)
      existing.qtyAvailable = existing.qtyOnHand.minus(existing.qtyReserved)
    } else {
      branchMap.set(row.branchId, {
        branchId: row.branchId,
        branchName: row.branch.name,
        qtyOnHand: qty,
        qtyReserved: res,
        qtyAvailable: qty.minus(res),
        avgCost: new Decimal(row.averageCost.toString()),
      })
    }
  }
  const byBranch = Array.from(branchMap.values())

  // By lot
  const byLot = stockRows
    .filter((r) => r.lot)
    .map((r) => {
      const days = daysToExpiry(r.lot!.expiryDate)
      return {
        lotId: r.lot!.id,
        lotNumber: r.lot!.lotNumber,
        branchName: r.branch.name,
        zoneCode: r.zone?.code ?? null,
        qtyOnHand: new Decimal(r.qtyOnHand.toString()),
        expiryDate: r.lot!.expiryDate,
        daysToExpiry: days,
        status: r.lot!.status,
      }
    })
    .sort((a, b) => a.expiryDate.getTime() - b.expiryDate.getTime())

  const TRACKING_LABELS: Record<string, string> = {
    NONE: 'No tracking',
    LOT_AND_EXPIRY: 'Lot + Expiry',
    SERIAL: 'Serial',
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Link href="/inventory/stock" className="text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-medium">{item.name}</h1>
            {!item.isActive && (
              <span className="text-[10px] border rounded px-1.5 py-0.5 text-muted-foreground">
                Inactive
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="font-mono">{item.sku}</span>
            <span>·</span>
            <span>{item.category.name}</span>
            {item.brand && (
              <>
                <span>·</span>
                <span>{item.brand}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Badges */}
      <div className="flex flex-wrap gap-1.5">
        <span className="text-[10px] border rounded px-1.5 py-0.5">
          {TRACKING_LABELS[item.trackingMode]}
        </span>
        <span className="text-[10px] border rounded px-1.5 py-0.5">{item.baseUom}</span>
        {item.isColdChain && (
          <span className="text-[10px] border border-blue-300 text-blue-700 rounded px-1.5 py-0.5">
            Cold chain
          </span>
        )}
        {item.isControlled && (
          <span className="text-[10px] border border-orange-300 text-orange-700 rounded px-1.5 py-0.5">
            Controlled
          </span>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* By Branch */}
        <Card>
          <CardHeader className="py-3 px-4">
            <CardTitle className="text-sm">Stock by Branch</CardTitle>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            {byBranch.length === 0 ? (
              <p className="px-4 py-4 text-xs text-muted-foreground">No stock on hand.</p>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="text-left px-4 py-2 font-medium">Branch</th>
                    <th className="text-right px-4 py-2 font-medium">On Hand</th>
                    <th className="text-right px-4 py-2 font-medium">Reserved</th>
                    <th className="text-right px-4 py-2 font-medium">Available</th>
                    {canViewCost && <th className="text-right px-4 py-2 font-medium">Avg Cost</th>}
                  </tr>
                </thead>
                <tbody>
                  {byBranch.map((b) => (
                    <tr key={b.branchId} className="border-b last:border-0">
                      <td className="px-4 py-2 font-medium">{b.branchName}</td>
                      <td className="px-4 py-2 text-right tabular-nums">
                        {formatQty(b.qtyOnHand)}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                        {formatQty(b.qtyReserved)}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums font-semibold">
                        {formatQty(b.qtyAvailable)}
                      </td>
                      {canViewCost && (
                        <td className="px-4 py-2 text-right tabular-nums">
                          {formatMoney(b.avgCost.toString())}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        {/* By Lot */}
        {item.trackingMode !== 'NONE' && (
          <Card>
            <CardHeader className="py-3 px-4">
              <CardTitle className="text-sm">Lots (FEFO order)</CardTitle>
            </CardHeader>
            <CardContent className="px-0 pb-0">
              {byLot.length === 0 ? (
                <p className="px-4 py-4 text-xs text-muted-foreground">No lots on hand.</p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b text-muted-foreground">
                      <th className="text-left px-4 py-2 font-medium">Lot</th>
                      <th className="text-left px-4 py-2 font-medium">Branch</th>
                      <th className="text-right px-4 py-2 font-medium">Qty</th>
                      <th className="text-right px-4 py-2 font-medium">Expiry</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byLot.map((lot) => (
                      <tr
                        key={`${lot.lotId}:${lot.branchName}`}
                        className={cn(
                          'border-b last:border-0',
                          lot.daysToExpiry < 0 && 'bg-red-50/60',
                          lot.daysToExpiry >= 0 && lot.daysToExpiry <= 7 && 'bg-amber-50/40',
                        )}
                      >
                        <td className="px-4 py-2 font-mono text-[11px]">{lot.lotNumber}</td>
                        <td className="px-4 py-2 text-muted-foreground">{lot.branchName}</td>
                        <td className="px-4 py-2 text-right tabular-nums">
                          {formatQty(lot.qtyOnHand)}
                        </td>
                        <td className="px-4 py-2 text-right">
                          <span
                            className={cn(
                              lot.daysToExpiry < 0
                                ? 'text-red-700 font-medium'
                                : lot.daysToExpiry <= 7
                                  ? 'text-orange-600'
                                  : 'text-muted-foreground',
                            )}
                          >
                            {formatDate(lot.expiryDate)}
                            <span className="ml-1 text-[10px]">
                              ({lot.daysToExpiry < 0 ? 'exp' : `${lot.daysToExpiry}d`})
                            </span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Reorder Rules (Manager only) */}
      {isManager && reorderRules.length > 0 && (
        <Card>
          <CardHeader className="py-3 px-4">
            <CardTitle className="text-sm">Reorder Rules</CardTitle>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="text-left px-4 py-2 font-medium">Branch</th>
                  <th className="text-right px-4 py-2 font-medium">Min</th>
                  <th className="text-right px-4 py-2 font-medium">ROP</th>
                  <th className="text-right px-4 py-2 font-medium">Max</th>
                  <th className="text-right px-4 py-2 font-medium">Lead time</th>
                </tr>
              </thead>
              <tbody>
                {reorderRules.map((r) => (
                  <tr key={r.id} className="border-b last:border-0">
                    <td className="px-4 py-2 font-medium">{r.branch.name}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatQty(r.minLevel)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatQty(r.reorderPoint)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatQty(r.maxLevel)}</td>
                    <td className="px-4 py-2 text-right text-muted-foreground">
                      {r.leadTimeDays}d
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Recent Movements */}
      <Card>
        <CardHeader className="py-3 px-4">
          <CardTitle className="text-sm">Recent Movements</CardTitle>
        </CardHeader>
        <CardContent className="px-0 pb-0">
          {recentMovements.length === 0 ? (
            <p className="px-4 py-4 text-xs text-muted-foreground">No movements yet.</p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="text-left px-4 py-2 font-medium">Date</th>
                  <th className="text-left px-4 py-2 font-medium">Type</th>
                  <th className="text-left px-4 py-2 font-medium hidden md:table-cell">Branch</th>
                  <th className="text-left px-4 py-2 font-medium hidden lg:table-cell">Doc</th>
                  <th className="text-right px-4 py-2 font-medium">Qty</th>
                  {canViewCost && (
                    <th className="text-right px-4 py-2 font-medium hidden xl:table-cell">Total</th>
                  )}
                  <th className="text-left px-4 py-2 font-medium hidden sm:table-cell">By</th>
                </tr>
              </thead>
              <tbody>
                {recentMovements.map((m) => {
                  const isPositive = m.qtyDelta.gt(0)
                  const docNumber =
                    m.goodsReceipt?.docNumber ??
                    m.stockIssue?.docNumber ??
                    m.transfer?.docNumber ??
                    m.adjustment?.docNumber ??
                    null
                  return (
                    <tr key={m.id.toString()} className="border-b last:border-0">
                      <td className="px-4 py-2 text-muted-foreground whitespace-nowrap">
                        {formatDateTime(m.occurredAt)}
                      </td>
                      <td className="px-4 py-2">
                        <MovementTypeBadge type={m.type} />
                      </td>
                      <td className="px-4 py-2 text-muted-foreground hidden md:table-cell">
                        {m.branch.name}
                      </td>
                      <td className="px-4 py-2 font-mono text-[11px] text-muted-foreground hidden lg:table-cell">
                        {docNumber ?? '—'}
                      </td>
                      <td
                        className={cn(
                          'px-4 py-2 text-right tabular-nums font-mono',
                          isPositive ? 'text-green-700' : 'text-red-700',
                        )}
                      >
                        {isPositive ? '+' : ''}
                        {parseFloat(m.qtyDelta.toString()).toFixed(0)}
                      </td>
                      {canViewCost && (
                        <td className="px-4 py-2 text-right tabular-nums text-muted-foreground hidden xl:table-cell">
                          {formatMoney(m.totalCost.toString())}
                        </td>
                      )}
                      <td className="px-4 py-2 text-muted-foreground hidden sm:table-cell truncate max-w-[80px]">
                        {m.createdBy.fullName.split(' ')[0]}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
