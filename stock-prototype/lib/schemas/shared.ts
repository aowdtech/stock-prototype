import { z } from 'zod'

export const decimalString = z
  .string()
  .regex(/^\d+(\.\d+)?$/, 'Must be a positive number')

export const decimalStringAllowNegative = z
  .string()
  .regex(/^-?\d+(\.\d+)?$/, 'Must be a number')

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
})
