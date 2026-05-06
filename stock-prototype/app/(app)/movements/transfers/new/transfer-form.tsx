'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useForm, useFieldArray } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { createTransferSchema, type CreateTransferInput } from '@/lib/schemas/transfer'

interface Props {
  branches: Array<{ id: string; name: string }>
  items: Array<{ id: string; name: string; sku: string }>
  lots: Array<{ id: string; lotNumber: string; itemId: string; expiryDate: string }>
  defaultSourceBranchId?: string
}

export default function TransferForm({ branches, items, lots, defaultSourceBranchId }: Props) {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const {
    register,
    control,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<CreateTransferInput>({
    resolver: zodResolver(createTransferSchema),
    defaultValues: {
      sourceBranchId: defaultSourceBranchId ?? '',
      destBranchId: '',
      lines: [{ itemId: '', qtySent: '' }],
    },
  })

  const { fields, append, remove } = useFieldArray({ control, name: 'lines' })
  const watchedLines = watch('lines')

  const getLotsForItem = (itemId: string) =>
    lots.filter((l) => l.itemId === itemId)

  const onSubmit = async (data: CreateTransferInput) => {
    setSubmitting(true)
    setError(null)
    try {
      const res = await fetch('/api/movements/transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      const json = await res.json()
      if (!json.ok) {
        const msg = json.error?.message ?? 'Failed to create transfer'
        setError(msg)
        toast.error(msg)
        return
      }
      toast.success('Transfer draft created')
      router.push(`/movements/transfers/${json.data.id}`)
      router.refresh()
    } catch {
      const msg = 'Network error, please try again'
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
          <label className="block text-sm font-medium text-gray-700 mb-1">Source Branch *</label>
          <select
            {...register('sourceBranchId')}
            className="w-full h-9 rounded-md border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Select source branch</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          {errors.sourceBranchId && (
            <p className="text-xs text-red-600 mt-1">{errors.sourceBranchId.message}</p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Destination Branch *
          </label>
          <select
            {...register('destBranchId')}
            className="w-full h-9 rounded-md border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Select destination branch</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          {errors.destBranchId && (
            <p className="text-xs text-red-600 mt-1">{errors.destBranchId.message}</p>
          )}
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
        <textarea
          {...register('notes')}
          rows={2}
          placeholder="Optional notes..."
          className="w-full rounded-md border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-gray-700">Transfer Lines</h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => append({ itemId: '', qtySent: '' })}
          >
            <Plus className="h-4 w-4 mr-1" />
            Add Line
          </Button>
        </div>

        <div className="space-y-3">
          {fields.map((field, index) => {
            const watchedItem = watchedLines?.[index]?.itemId
            const itemLots = watchedItem ? getLotsForItem(watchedItem) : []

            return (
              <div
                key={field.id}
                className="grid grid-cols-12 gap-3 items-end border border-gray-200 rounded-lg p-3"
              >
                <div className="col-span-5">
                  <label className="block text-xs text-gray-500 mb-1">Item *</label>
                  <select
                    {...register(`lines.${index}.itemId`)}
                    className="w-full h-8 rounded-md border border-gray-200 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">Select item</option>
                    {items.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.sku} — {i.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-span-3">
                  <label className="block text-xs text-gray-500 mb-1">Lot # (optional)</label>
                  <select
                    {...register(`lines.${index}.lotId`)}
                    className="w-full h-8 rounded-md border border-gray-200 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">Any lot</option>
                    {itemLots.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.lotNumber} (exp {l.expiryDate.slice(0, 10)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-span-3">
                  <label className="block text-xs text-gray-500 mb-1">Qty Sent *</label>
                  <input
                    type="text"
                    {...register(`lines.${index}.qtySent`)}
                    placeholder="0"
                    className="w-full h-8 rounded-md border border-gray-200 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="col-span-1">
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

      <div className="rounded-md bg-blue-50 border border-blue-200 px-4 py-3 text-xs text-blue-700">
        Transfer is created as a <strong>Draft</strong>. Stock is not deducted until you Ship it.
      </div>

      <div className="flex justify-end gap-3 pt-2 border-t border-gray-200">
        <Button
          type="button"
          variant="outline"
          onClick={() => router.back()}
          disabled={submitting}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? 'Creating...' : 'Create Draft'}
        </Button>
      </div>
    </form>
  )
}
