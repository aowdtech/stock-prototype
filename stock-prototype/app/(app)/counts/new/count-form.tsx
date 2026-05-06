'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'

interface Props {
  branches: Array<{ id: string; name: string }>
  categories: Array<{ id: string; name: string }>
  defaultBranchId?: string
}

export default function CountForm({ branches, categories, defaultBranchId }: Props) {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    const fd = new FormData(e.currentTarget)
    try {
      const res = await fetch('/api/counts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          branchId: fd.get('branchId'),
          type: fd.get('type'),
          isBlind: fd.get('isBlind') === 'true',
          notes: fd.get('notes') || undefined,
          categoryFilter: fd.get('categoryFilter') || undefined,
        }),
      })
      const json = await res.json()
      if (!json.ok) {
        const msg = json.error?.message ?? 'Failed to create count session'
        setError(msg)
        toast.error(msg)
        return
      }
      toast.success('Count session created')
      router.push(`/counts/${json.data.id}`)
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
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="rounded-md bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Branch *</label>
          <select
            name="branchId"
            defaultValue={defaultBranchId ?? ''}
            required
            className="w-full h-9 rounded-md border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Select branch</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Count Type *</label>
          <select
            name="type"
            defaultValue="CYCLE"
            className="w-full h-9 rounded-md border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="FULL">Full Count</option>
            <option value="CYCLE">Cycle Count</option>
            <option value="SPOT">Spot Count</option>
          </select>
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Category Filter</label>
        <select
          name="categoryFilter"
          className="w-full h-9 rounded-md border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <p className="text-xs text-gray-500 mt-1">Leave blank to count all items</p>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Count Mode</label>
        <select
          name="isBlind"
          defaultValue="true"
          className="w-full h-9 rounded-md border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="true">Blind (counters cannot see system qty)</option>
          <option value="false">Non-blind (system qty visible)</option>
        </select>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
        <textarea
          name="notes"
          rows={2}
          placeholder="Optional notes..."
          className="w-full rounded-md border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      <div className="rounded-md bg-blue-50 border border-blue-200 px-4 py-3 text-xs text-blue-700">
        Starting a count session will snapshot all current stock positions at this branch as count lines.
      </div>

      <div className="flex justify-end gap-3 pt-2 border-t border-gray-200">
        <Link href="/counts">
          <Button variant="outline" type="button" disabled={submitting}>Cancel</Button>
        </Link>
        <Button type="submit" disabled={submitting}>
          {submitting ? 'Starting...' : 'Start Count'}
        </Button>
      </div>
    </form>
  )
}
