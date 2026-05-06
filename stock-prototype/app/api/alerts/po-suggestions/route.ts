import { type NextRequest, NextResponse } from 'next/server'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { branchScope } from '@/lib/scope'
import { buildCsv } from '@/lib/csv'

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    const sp = req.nextUrl.searchParams
    const branchId = branchScope(session, sp.get('branchId') ?? undefined)
    const format = sp.get('format')

    // Get all active reorder rules
    const rules = await db.reorderRule.findMany({
      where: {
        isActive: true,
        ...(branchId ? { branchId } : {}),
      },
      include: {
        item: { include: { category: true } },
        branch: true,
      },
    })

    // Aggregate stock on hand per item+branch
    const stockRows = await db.stockOnHand.findMany({
      where: {
        ...(branchId ? { branchId } : {}),
        item: { isActive: true, deletedAt: null },
      },
    })

    const stockMap = new Map<string, Decimal>()
    for (const row of stockRows) {
      const key = `${row.itemId}:${row.branchId}`
      const prev = stockMap.get(key) ?? new Decimal(0)
      stockMap.set(
        key,
        prev.plus(row.qtyOnHand).minus(row.qtyReserved),
      )
    }

    // Identify low-stock items
    const lowItems = rules.flatMap((rule) => {
      const key = `${rule.itemId}:${rule.branchId}`
      const qty = stockMap.get(key) ?? new Decimal(0)
      const rop = new Decimal(rule.reorderPoint.toString())
      if (qty.gte(rop)) return []
      const suggestedQty = new Decimal(rule.maxLevel.toString()).minus(qty)
      return [{
        itemId: rule.itemId,
        sku: rule.item.sku,
        name: rule.item.name,
        categoryName: rule.item.category.name,
        baseUom: rule.item.baseUom,
        branchId: rule.branchId,
        branchName: rule.branch.name,
        qtyAvailable: qty,
        reorderPoint: rop,
        maxLevel: new Decimal(rule.maxLevel.toString()),
        suggestedQty,
        leadTimeDays: rule.leadTimeDays,
      }]
    })

    if (lowItems.length === 0) {
      if (format === 'csv') {
        const csv = buildCsv(
          ['Supplier', 'SKU', 'Item', 'Category', 'Branch', 'QtyAvailable', 'SuggestOrder', 'UOM', 'LeadDays'],
          [],
        )
        return new NextResponse(csv, {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="po-suggestions.csv"',
          },
        })
      }
      return ok({ groups: [], total: 0 })
    }

    // Find last supplier for each item+branch from GoodsReceipts
    const itemIds = [...new Set(lowItems.map((i) => i.itemId))]
    const branchIds = [...new Set(lowItems.map((i) => i.branchId))]

    const lastReceipts = await db.goodsReceipt.findMany({
      where: {
        branchId: { in: branchIds },
        lines: { some: { itemId: { in: itemIds } } },
      },
      include: {
        supplier: true,
        lines: { where: { itemId: { in: itemIds } }, select: { itemId: true } },
      },
      orderBy: { receivedDate: 'desc' },
    })

    // Map item+branch → supplier (first match = most recent)
    const supplierMap = new Map<string, { id: string; name: string; code: string } | null>()
    for (const receipt of lastReceipts) {
      for (const line of receipt.lines) {
        const key = `${line.itemId}:${receipt.branchId}`
        if (!supplierMap.has(key)) {
          supplierMap.set(key, {
            id: receipt.supplier.id,
            name: receipt.supplier.name,
            code: receipt.supplier.code,
          })
        }
      }
    }

    // Build suggestion rows with supplier info
    const rows = lowItems.map((item) => {
      const key = `${item.itemId}:${item.branchId}`
      const supplier = supplierMap.get(key) ?? null
      return { ...item, supplier }
    })

    // Group by supplier
    type Group = {
      supplierId: string | null
      supplierName: string
      supplierCode: string
      items: typeof rows
    }

    const groupMap = new Map<string, Group>()
    for (const row of rows) {
      const gKey = row.supplier?.id ?? '__none__'
      if (!groupMap.has(gKey)) {
        groupMap.set(gKey, {
          supplierId: row.supplier?.id ?? null,
          supplierName: row.supplier?.name ?? 'No Supplier',
          supplierCode: row.supplier?.code ?? '-',
          items: [],
        })
      }
      groupMap.get(gKey)!.items.push(row)
    }

    const groups = Array.from(groupMap.values()).sort((a, b) =>
      a.supplierName.localeCompare(b.supplierName),
    )

    if (format === 'csv') {
      const csvRows: (string | number)[][] = []
      for (const group of groups) {
        for (const item of group.items) {
          csvRows.push([
            group.supplierName,
            item.sku,
            item.name,
            item.categoryName,
            item.branchName,
            item.qtyAvailable.toFixed(4),
            item.suggestedQty.toFixed(4),
            item.baseUom,
            item.leadTimeDays,
          ])
        }
      }
      const csv = buildCsv(
        ['Supplier', 'SKU', 'Item', 'Category', 'Branch', 'QtyAvailable', 'SuggestOrder', 'UOM', 'LeadDays'],
        csvRows,
      )
      return new NextResponse(csv, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="po-suggestions.csv"',
        },
      })
    }

    const serialized = groups.map((g) => ({
      supplierId: g.supplierId,
      supplierName: g.supplierName,
      supplierCode: g.supplierCode,
      items: g.items.map((i) => ({
        itemId: i.itemId,
        sku: i.sku,
        name: i.name,
        categoryName: i.categoryName,
        baseUom: i.baseUom,
        branchId: i.branchId,
        branchName: i.branchName,
        qtyAvailable: i.qtyAvailable.toFixed(4),
        reorderPoint: i.reorderPoint.toFixed(4),
        maxLevel: i.maxLevel.toFixed(4),
        suggestedQty: i.suggestedQty.toFixed(4),
        leadTimeDays: i.leadTimeDays,
      })),
    }))

    return ok({ groups: serialized, total: rows.length })
  } catch (e) {
    return err(e)
  }
}
