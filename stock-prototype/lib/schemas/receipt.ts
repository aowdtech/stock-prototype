import { z } from 'zod'
import { decimalString } from './shared'

export const createReceiptSchema = z.object({
  branchId: z.string().cuid(),
  supplierId: z.string().cuid(),
  poReference: z.string().optional(),
  invoiceNumber: z.string().optional(),
  invoiceAmount: decimalString.optional(),
  isVatIncluded: z.boolean().default(true),
  vatRate: decimalString.default('7'),
  receivedDate: z.string().datetime(),
  notes: z.string().optional(),
  lines: z
    .array(
      z.object({
        itemId: z.string().cuid(),
        lotNumber: z.string().min(1),
        manufactureDate: z.string().datetime().optional(),
        expiryDate: z.string().datetime(),
        qty: decimalString,
        unitCost: decimalString,
        notes: z.string().optional(),
      }),
    )
    .min(1),
})

export type CreateReceiptInput = z.infer<typeof createReceiptSchema>
