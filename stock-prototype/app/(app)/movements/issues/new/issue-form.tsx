'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useForm, useFieldArray, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Plus, Trash2, Info } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { createIssueSchema, type CreateIssueInput } from '@/lib/schemas/issue'

interface Props {
  branches: Array<{ id: string; name: string }>
  items: Array<{ id: string; name: string; sku: string }>
  lots: Array<{ id: string; lotNumber: string; itemId: string; expiryDate: string }>
  defaultBranchId?: string
}

const ISSUE_REASONS = [
  { value: 'USED_IN_TREATMENT', label: 'Used in Treatment' },
  { value: 'DAMAGED', label: 'Damaged' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'SAMPLE', label: 'Sample' },
  { value: 'INTERNAL_USE', label: 'Internal Use' },
  { value: 'OTHER', label: 'Other' },
]

export default function IssueForm({ branches, items, lots, defaultBranchId }: Props) {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fefoSuggestions, setFefoSuggestions] = useState<Record<number, Array<{
    lotId: string; lotNumber: string; qtyToTake: string; qtyAvailable: string; daysToExpiry: number
  }>>>({})

  const {
    register,
    control,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<CreateIssueInput>({
    resolver: zodResolver(createIssueSchema),
    defaultValues: {
      branchId: defaultBranchId ?? '',
      reason: 'USED_IN_TREATMENT',
      occurredAt: new Date().toISOString(),
      lines: [
        { itemId: '', qty: '', fefoOverridden: false },
      ],
    },
  })

  const { fields, append, remove } = useFieldArray({ control, name: 'lines' })
  const watchedLines = useWatch({ control, name: 'lines' })
  const watchedBranchId = useWatch({ control, name: 'branchId' })

  const fetchFEFO = async (index: number) => {
    const branchId = getValues('branchId')
    const itemId = getValues(`lines.${index}.itemId`)
    const qty = getValues(`lines.${index}.qty`)
    if (!branchId || !itemId || !qty) return

    try {
      const res = await fetch(
        `/api/lots/fefo-suggest?itemId=${itemId}&branchId=${branchId}&qty=${qty}`,
      )
      const json = await res.json()
      if (json.ok) {
        setFefoSuggestions((prev) => ({ ...prev, [index]: json.data.suggestion }))
      }
    } catch {
      // silent
    }
  }

  const getLotsForItem = (itemId: string) => {
    return lots.filter((l) => l.itemId === itemId)
  }

  const onSubmit = async (data: CreateIssueInput) => {
    setSubmitting(true)
    setError(null)
    try {
      const res = await fetch('/api/movements/issues', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      const json = await res.json()
      if (!json.ok) {
        const msg = json.error?.message ?? 'Failed to create issue'
        setError(msg)
        toast.error(msg)
        return
      }
      toast.success('Issue submitted successfully')
      router.push(`/movements/issues/${json.data.id}`)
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
          <label className="block text-sm font-medium text-gray-700 mb-1">Reason *</label>
          <select
            {...register('reason')}
            className="w-full h-9 rounded-md border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {ISSUE_REASONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Date</label>
          <input
            type="date"
            {...register('occurredAt', {
              setValueAs: (v: string) => (v ? new Date(v).toISOString() : undefined),
            })}
            defaultValue={new Date().toISOString().slice(0, 10)}
            className="w-full h-9 rounded-md border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Reference</label>
          <input
            type="text"
            {...register('reference')}
            placeholder="Treatment ID, patient ref..."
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

      <div className="rounded-md bg-blue-50 border border-blue-200 px-4 py-3 flex items-start gap-2">
        <Info className="h-4 w-4 text-blue-500 mt-0.5 shrink-0" />
        <p className="text-xs text-blue-700">
          FEFO (First Expired First Out) lots are suggested automatically. Click &quot;Suggest FEFO&quot; after entering item and qty to see the recommendation.
          Issues over ฿3,000 require manager approval.
        </p>
      </div>

      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-gray-700">Issue Lines</h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              append({
                itemId: '',
                qty: '',
                fefoOverridden: false,
              })
            }
          >
            <Plus className="h-4 w-4 mr-1" />
            Add Line
          </Button>
        </div>

        <div className="space-y-4">
          {fields.map((field, index) => {
            const watchedItem = watchedLines?.[index]?.itemId
            const itemLots = watchedItem ? getLotsForItem(watchedItem) : []
            const suggestion = fefoSuggestions[index]

            return (
              <div key={field.id} className="border border-gray-200 rounded-lg p-4 space-y-3">
                <div className="grid grid-cols-12 gap-3 items-end">
                  <div className="col-span-4">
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
                    <label className="block text-xs text-gray-500 mb-1">Lot # (optional)</label>
                    <select
                      {...register(`lines.${index}.lotId`)}
                      className="w-full h-8 rounded-md border border-gray-200 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">Auto FEFO</option>
                      {itemLots.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.lotNumber} (exp {l.expiryDate.slice(0, 10)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="col-span-2">
                    <label className="block text-xs text-gray-500 mb-1">Qty *</label>
                    <input
                      type="text"
                      {...register(`lines.${index}.qty`)}
                      placeholder="0"
                      className="w-full h-8 rounded-md border border-gray-200 px-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    {errors.lines?.[index]?.qty && (
                      <p className="text-xs text-red-600 mt-0.5">
                        {errors.lines[index]?.qty?.message}
                      </p>
                    )}
                  </div>

                  <div className="col-span-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs w-full"
                      onClick={() => fetchFEFO(index)}
                      disabled={!watchedBranchId || !watchedItem}
                    >
                      Suggest FEFO
                    </Button>
                  </div>

                  <div className="col-span-2 flex justify-end">
                    {fields.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          remove(index)
                          setFefoSuggestions((prev) => {
                            const next = { ...prev }
                            delete next[index]
                            return next
                          })
                        }}
                        className="h-8 w-8 flex items-center justify-center rounded-md text-gray-400 hover:text-red-500 hover:bg-red-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                {suggestion && suggestion.length > 0 && (
                  <div className="bg-blue-50 rounded-md p-2">
                    <p className="text-xs font-medium text-blue-700 mb-1">FEFO Suggestion:</p>
                    <div className="space-y-1">
                      {suggestion.map((s) => (
                        <div key={s.lotId} className="flex justify-between text-xs text-blue-700">
                          <span>
                            Lot {s.lotNumber} ({s.daysToExpiry}d to expiry)
                          </span>
                          <span>
                            Take {s.qtyToTake} of {s.qtyAvailable} available
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id={`fefo-override-${index}`}
                    {...register(`lines.${index}.fefoOverridden`)}
                    className="h-4 w-4 rounded border-gray-300"
                  />
                  <label
                    htmlFor={`fefo-override-${index}`}
                    className="text-xs text-gray-600"
                  >
                    Override FEFO (requires reason)
                  </label>
                </div>

                {watchedLines?.[index]?.fefoOverridden && (
                  <div>
                    <input
                      type="text"
                      {...register(`lines.${index}.overrideReason`)}
                      placeholder="Reason for overriding FEFO..."
                      className="w-full h-8 rounded-md border border-amber-300 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                    {errors.lines?.[index]?.overrideReason && (
                      <p className="text-xs text-red-600 mt-0.5">
                        {errors.lines[index]?.overrideReason?.message}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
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
          {submitting ? 'Submitting...' : 'Submit Issue'}
        </Button>
      </div>
    </form>
  )
}
