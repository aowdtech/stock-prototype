import { type NextRequest } from 'next/server'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { getSession } from '@/lib/auth'
import { ok, err } from '@/lib/response'
import { ValidationError } from '@/lib/errors'
import { suggestLotsForIssue } from '@/lib/fefo'
import { daysToExpiry } from '@/lib/stock'

export async function GET(req: NextRequest) {
  try {
    await getSession()
    const sp = req.nextUrl.searchParams
    const itemId = sp.get('itemId')
    const branchId = sp.get('branchId')
    const qty = sp.get('qty')

    if (!itemId || !branchId || !qty) {
      throw new ValidationError('itemId, branchId, and qty are required')
    }

    let qtyNeeded: Decimal
    try {
      qtyNeeded = new Decimal(qty)
      if (qtyNeeded.lte(0)) throw new Error()
    } catch {
      throw new ValidationError('qty must be a positive number')
    }

    const result = await suggestLotsForIssue(db, { itemId, branchId, qtyNeeded })

    return ok({
      suggestion: result.suggestion.map((s) => ({
        lotId: s.lotId,
        lotNumber: s.lotNumber,
        qtyToTake: s.qty.toString(),
        expiryDate: s.expiryDate,
        daysToExpiry: daysToExpiry(s.expiryDate),
        qtyAvailable: s.qtyAvailable.toString(),
      })),
      shortfall: result.shortfall.toString(),
    })
  } catch (e) {
    return err(e)
  }
}
