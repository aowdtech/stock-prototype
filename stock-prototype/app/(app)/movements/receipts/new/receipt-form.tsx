'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useForm, useFieldArray } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { createReceiptSchema, type CreateReceiptInput } from '@/lib/schemas/receipt'

interface Props {
  branches: Array<{ id: string; name: string }>
  suppliers: Array<{ id: string; name: string }>
  items: Array<{ id: string; name: string; sku: string }>
  defaultBranchId?: string
}

export default function ReceiptForm({ branches, suppliers, items, defaultBranchId }: Props) {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<CreateReceiptInput>({
    resolver: zodResolver(createReceiptSchema),
    defaultValues: {
      branchId: defaultBranchId ?? '',
      isVatIncluded: true,
      vatRate: '7',
      receivedDate: new Date().toISOString(),
      lines: [
        {
          itemId: '',
          lotNumber: '',
          expiryDate: '',
          qty: '',
          unitCost: '',
        },
      ],
    },
  })

  const { fields, append, remove } = useFieldArray({ control, name: 'lines' })

  const onSubmit = async (data: CreateReceiptInput) => {
    setSubmitting(true)
    setError(null)
    try {
      const res = await fetch('/api/movements/receipts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      const json = await res.json()
      if (!json.ok) {
        const msg = json.error?.message ?? 'Failed to create receipt'
        setError(msg)
        toast.error(msg)
        return
      }
      toast.success('Receipt posted successfully')
      router.push(`/movements/receipts/${json.data.id}`)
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
          <label className="block text-sm font-medium text-gray-700 mb-1">Branch *</label>
          <select
            {...register('branchId')}
            className="w-full h-9 rounded-md border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Select branch</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          {errors.branchId && (
            <p className="text-xs text-red-600 mt-1">{errors.branchId.message}</p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Supplier *</label>
          <select
            {...register('supplierId')}
            className="w-full h-9 rounded-md border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Select supplier</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {errors.supplierId && (
            <p className="text-xs text-red-600 mt-1">{errors.supplierId.message}</p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Received Date *</label>
          <input
            type="date"
            {...register('receivedDate', {
              setValueAs: (v: string) => (v ? new Date(v).toISOString() : ''),
            })}
            defaultValue={new Date().toISOString().slice(0, 10)}
            className="w-full h-9 rounded-md border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          {errors.receivedDate && (
            <p className="text-xs text-red-600 mt-1">{errors.receivedDate.message}</p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Invoice Number</label>
          <input
            type="text"
            {...register('invoiceNumber')}
            placeholder="INV-12345"
            className="w-full h-9 rounded-md border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">PO Reference</label>
          <input
            type="text"
            {...register('poReference')}
            placeholder="PO-2026-001"
            className="w-full h-9 rounded-md border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Invoice Amount</label>
          <input
            type="text"
            {...register('invoiceAmount')}
            placeholder="0.00"
            className="w-full h-9 rounded-md border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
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
          <h2 className="text-sm font-semibold text-gray-700">Receipt Lines</h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              append({
                itemId: '',
                lotNumber: '',
                expiryDate: '',
                qty: '',
                unitCost: '',
              })
            }
          >
            <Plus className="h-4 w-4 mr-1" />
            Add Line
          </Button>
        </div>

        <div className="space-y-3">
          {fields.map((field, index) => (
            <div
              key={field.id}
              className="grid grid-cols-12 gap-2 items-start border border-gray-200 rounded-lg p-3"
            >
              <div className="col-span-3">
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
                {errors.lines?.[index]?.itemId && (
                  <p className="text-xs text-red-600 mt-0.5">
                    {errors.lines[index]?.itemId?.message}
                  </p>
                )}
              </div>

              <div className="col-span-2">
                <label className="block text-xs text-gray-500 mb-1">Lot # *</label>
                <input
                  type="text"
                  {...register(`lines.${index}.lotNumber`)}
                  placeholder="LOT-001"
                  className="w-full h-8 rounded-md border border-gray-200 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="col-span-2">
                <label className="block text-xs text-gray-500 mb-1">Expiry Date *</label>
                <input
                  type="date"
                  {...register(`lines.${index}.expiryDate`, {
                    setValueAs: (v: string) => (v ? new Date(v).toISOString() : ''),
                  })}
                  className="w-full h-8 rounded-md border border-gray-200 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="col-span-2">
                <label className="block text-xs text-gray-500 mb-1">Mfg Date</label>
                <input
                  type="date"
                  {...register(`lines.${index}.manufactureDate`, {
                    setValueAs: (v: string) =>
                      v ? new Date(v).toISOString() : undefined,
                  })}
                  className="w-full h-8 rounded-md border border-gray-200 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="col-span-1">
                <label className="block text-xs text-gray-500 mb-1">Qty *</label>
                <input
                  type="text"
                  {...register(`lines.${index}.qty`)}
                  placeholder="0"
                  className="w-full h-8 rounded-md border border-gray-200 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="col-span-1">
                <label className="block text-xs text-gray-500 mb-1">Unit Cost *</label>
                <input
                  type="text"
                  {...register(`lines.${index}.unitCost`)}
                  placeholder="0.00"
                  className="w-full h-8 rounded-md border border-gray-200 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="col-span-1 pt-5">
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
          ))}
        </div>
        {errors.lines?.root && (
          <p className="text-xs text-red-600 mt-1">{errors.lines.root.message}</p>
        )}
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
          {submitting ? 'Posting...' : 'Post Receipt'}
        </Button>
      </div>
    </form>
  )
}
