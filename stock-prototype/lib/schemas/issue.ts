import { z } from 'zod'
import { decimalString } from './shared'

export const createIssueSchema = z.object({
  branchId: z.string().cuid(),
  reason: z.enum(['USED_IN_TREATMENT', 'DAMAGED', 'EXPIRED', 'SAMPLE', 'INTERNAL_USE', 'OTHER']),
  reference: z.string().optional(),
  occurredAt: z.string().datetime().optional(),
  notes: z.string().optional(),
  lines: z
    .array(
      z.object({
        itemId: z.string().cuid(),
        lotId: z.string().cuid().optional(),
        qty: decimalString,
        fefoOverridden: z.boolean().default(false),
        overrideReason: z.string().optional(),
      }),
    )
    .min(1),
})

export type CreateIssueInput = z.infer<typeof createIssueSchema>
