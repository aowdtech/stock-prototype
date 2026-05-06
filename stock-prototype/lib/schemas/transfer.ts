import { z } from 'zod'
import { decimalString } from './shared'

export const createTransferSchema = z.object({
  sourceBranchId: z.string().cuid(),
  destBranchId: z.string().cuid(),
  notes: z.string().optional(),
  lines: z
    .array(
      z.object({
        itemId: z.string().cuid(),
        lotId: z.string().cuid().optional(),
        qtySent: decimalString,
      }),
    )
    .min(1),
})

export const receiveTransferSchema = z.object({
  lines: z
    .array(
      z.object({
        transferLineId: z.string().cuid(),
        qtyReceived: decimalString,
        discrepancyNote: z.string().optional(),
      }),
    )
    .min(1),
})

export const resolveDiscrepancySchema = z.object({
  resolution: z.enum(['LOST_IN_TRANSIT', 'RECOUNT', 'EDIT_RECEIVED']),
  lines: z
    .array(
      z.object({
        transferLineId: z.string().cuid(),
        qtyReceived: decimalString,
      }),
    )
    .optional(),
  decisionNote: z.string().min(3),
})

export type CreateTransferInput = z.infer<typeof createTransferSchema>
export type ReceiveTransferInput = z.infer<typeof receiveTransferSchema>
export type ResolveDiscrepancyInput = z.infer<typeof resolveDiscrepancySchema>
