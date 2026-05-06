import { z } from 'zod'
import { decimalStringAllowNegative } from './shared'

export const createAdjustmentSchema = z.object({
  branchId: z.string().cuid(),
  reason: z.enum([
    'COUNT_VARIANCE',
    'DAMAGE',
    'EXPIRED_WRITE_OFF',
    'THEFT_LOSS',
    'SYSTEM_CORRECTION',
    'OTHER',
  ]),
  occurredAt: z.string().datetime().optional(),
  notes: z.string().min(20, 'Notes must be at least 20 characters'),
  countSessionId: z.string().cuid().optional(),
  lines: z
    .array(
      z.object({
        itemId: z.string().cuid(),
        lotId: z.string().cuid().optional(),
        qtyDelta: decimalStringAllowNegative,
      }),
    )
    .min(1),
})

export type CreateAdjustmentInput = z.infer<typeof createAdjustmentSchema>
