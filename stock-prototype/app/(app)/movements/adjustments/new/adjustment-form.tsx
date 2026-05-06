'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useForm, useFieldArray, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { createAdjustmentSchema, type CreateAdjustmentInput } from '@/lib/schemas/adjustment'

interface Props {
  branches: Array<{ id: string; name: string }>
  items: Array<{ id: string; name: string; sku: string }>
  lots: Array<{ id: string; lotNumber: string; itemId: string; expiryDate: string }>
  defaultBranchId?: string
}

const REASONS = [
  { value: 'DAMAGE', label: 'Damage' },
  { value: 'EXPIRED_WRITE_OFF', label: 'Expired Write-off' },
  { value: 'THEFT_LOSS', label: 'Theft / Loss' },
  { value: 'SYSTEM_CORRECTION', label: 'System Correction' },
  { value: 'OTHER', label: 'Other' },
]

export default function AdjustmentForm({ branches, items, lots, defaultBranchId }: Props) {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<CreateAdjustmentInput>({
    resolver: zodResolver(createAdjustmentSchema),
    defaultValues: {
      branchId: defaultBranchId ?? '',
      reason: 'DAMAGE',
      notes: '',
      lines: [{ itemId: '', qtyDelta: '' }],
    },
  })

  const { fields, append, remove } = useFieldArray({ control, name: 'lines' })
  const watchedLines = useWatch({ control, name: 'lines' })

  const getLotsForItem = (itemId: string) => lots.filter((l) => l.itemId === itemId)

  const onSubmit = async (data: CreateAdjustmentInput) => {
    setSubmitting(true)
    setError(null)
    try {
      const res = await fetch('/api/movements/adjustments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      const json = await res.json()
      if (!json.ok) {
        const msg = json.error?.message ?? 'Failed to create adjustment'
        setError(msg)
        toast.error(msg)
        return
      }
      toast.success('Adjustment submitted for approval')
      router.push(`/movements/adjustments/${json.data.id}`)
      router.refresh()
    } catch {
      const msg = 'Network error'
      setError(msg)
      toast.error(msg)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
      {error && (
        <div className="rounded-md bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Branch *</label>
          <select
            {...register('branchId')}
            className="w-full h-9 rounded-md border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Select branch</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
          {errors.branchId && (
            <p className="text-xs text-red-600 mt-1">{errors.branchId.message}</p>
          )}
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Reason *</label>
          <select
            {...register('reason')}
            className="w-full h-9 rounded-md border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {REASONS.map((r) => (
              <option key={r.value} value={r.value}>{r.label}</option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Notes * <span className="text-gray-400 font-normal">(minimum 20 characters)</span>
        </label>
        <textarea
          {...register('notes')}
          rows={3}
          placeholder="Describe the reason for this adjustment in detail..."
          className="w-full rounded-md border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        {errors.notes && (
          <p className="text-xs text-red-600 mt-1">{errors.notes.message}</p>
        )}
      </div>

      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-gray-700">Adjustment Lines</h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => append({ itemId: '', qtyDelta: '' })}
          >
            <Plus className="h-4 w-4 mr-1" />
            Add Line
          </Button>
        </div>

        <p className="text-xs text-gray-500 mb-3">
          Use positive qty to add stock, negative qty to reduce stock.
        </p>

        <div className="space-y-3">
          {fields.map((field, index) => {
            const watchedItem = watchedLines?.[index]?.itemId
            const itemLots = watchedItem ? getLotsForItem(watchedItem) : []

            return (
              <div
                key={field.id}
                className="grid grid-cols-12 gap-3 items-end border border-gray-200 rounded-lg p-3"
              >
                <div className="col-span-4">
                  <label className="block text-xs text-gray-500 mb-1">Item *</label>
                  <select
                    {...register(`lines.${index}.itemId`)}
                    className="w-full h-8 rounded-md border border-gray-200 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">Select item</option>
                    {items.map((i) => (
                      <option key={i.id} value={i.id}>{i.sku} — {i.name}</option>
                    ))}
                  </select>
                </div>

                <div className="col-span-3">
                  <label className="block text-xs text-gray-500 mb-1">Lot # (optional)</label>
                  <select
                    {...register(`lines.${index}.lotId`)}
                    className="w-full h-8 rounded-md border border-gray-200 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">No lot</option>
                    {itemLots.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.lotNumber} (exp {l.expiryDate.slice(0, 10)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-span-3">
                  <label className="block text-xs text-gray-500 mb-1">Qty Delta *</label>
                  <input
                    type="text"
                    {...register(`lines.${index}.qtyDelta`)}
                    placeholder="-5 or +10"
                    className="w-full h-8 rounded-md border border-gray-200 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  {errors.lines?.[index]?.qtyDelta && (
                    <p className="text-xs text-red-600 mt-0.5">
                      {errors.lines[index]?.qtyDelta?.message}
                    </p>
                  )}
                </div>

                <div className="col-span-2 flex justify-end">
                  {fields.length > 1 && (
                    <button
                      type="button"
                      onClick={() => remove(index)}
                      className="h-8 w-8 flex items-center justify-center rounded-md text-gray-400 hover:text-red-500 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="rounded-md bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-700">
        Adjustments always require manager approval before stock is affected.
      </div>

      <div className="flex justify-end gap-3 pt-2 border-t border-gray-200">
        <Button type="button" variant="outline" onClick={() => router.back()} disabled={submitting}>
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? 'Submitting...' : 'Submit for Approval'}
        </Button>
      </div>
    </form>
  )
}
