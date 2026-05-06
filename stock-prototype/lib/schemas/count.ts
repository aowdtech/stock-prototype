import { z } from 'zod'
import { decimalString } from './shared'

export const createCountSessionSchema = z.object({
  branchId: z.string().cuid(),
  type: z.enum(['FULL', 'CYCLE', 'SPOT']),
  isBlind: z.boolean().default(true),
  scheduledAt: z.string().datetime().optional(),
  zoneFilter: z.string().optional(),
  categoryFilter: z.string().optional(),
  notes: z.string().optional(),
})

export const submitCountLinesSchema = z.object({
  lines: z.array(
    z.object({
      countLineId: z.string().cuid(),
      countedQty: decimalString,
      notes: z.string().optional(),
    }),
  ).min(1),
})

export type CreateCountSessionInput = z.infer<typeof createCountSessionSchema>
export type SubmitCountLinesInput = z.infer<typeof submitCountLinesSchema>
