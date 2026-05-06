'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

interface Item {
  id: string
  sku: string
  name: string
}

interface Props {
  items: Item[]
}

export function RecallForm({ items }: Props) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [selectedItemId, setSelectedItemId] = useState('')
  const [lotNumbers, setLotNumbers] = useState<string[]>([''])
  const [reason, setReason] = useState('')
  const [source, setSource] = useState('')

  function addLot() {
    setLotNumbers((prev) => [...prev, ''])
  }

  function updateLot(idx: number, value: string) {
    setLotNumbers((prev) => prev.map((l, i) => (i === idx ? value : l)))
  }

  function removeLot(idx: number) {
    setLotNumbers((prev) => prev.filter((_, i) => i !== idx))
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')

    const validLots = lotNumbers.map((l) => l.trim()).filter(Boolean)
    if (!selectedItemId) {
      setError('Please select an item')
      return
    }
    if (validLots.length === 0) {
      setError('At least one lot number is required')
      return
    }
    if (reason.trim().length < 10) {
      setError('Reason must be at least 10 characters')
      return
    }
    if (!source.trim()) {
      setError('Source is required')
      return
    }

    setSaving(true)
    try {
      const res = await fetch('/api/recall', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          affectedItemId: selectedItemId,
          affectedLotNumbers: validLots,
          reason: reason.trim(),
          source: source.trim(),
        }),
      })
      const json = await res.json()
      if (!json.ok) {
        const msg = json.error?.message ?? 'Failed to create recall'
        setError(msg)
        toast.error(msg)
        return
      }
      toast.success('Recall initiated')
      router.push(`/recall/${json.data.id}`)
      router.refresh()
    } catch {
      const msg = 'Network error. Please try again.'
      setError(msg)
      toast.error(msg)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5 max-w-lg">
      {error && (
        <div className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="item" className="text-xs">Affected Item *</Label>
        <select
          id="item"
          value={selectedItemId}
          onChange={(e) => setSelectedItemId(e.target.value)}
          required
          className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
        >
          <option value="">Select item...</option>
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              [{item.sku}] {item.name}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-2">
        <Label className="text-xs">Affected Lot Numbers *</Label>
        <div className="space-y-1.5">
          {lotNumbers.map((lot, idx) => (
            <div key={idx} className="flex gap-2">
              <Input
                value={lot}
                onChange={(e) => updateLot(idx, e.target.value)}
                placeholder={`Lot number ${idx + 1}`}
                className="h-8 text-sm font-mono"
              />
              {lotNumbers.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeLot(idx)}
                  className="text-muted-foreground hover:text-destructive transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={addLot}
          className="flex items-center gap-1 text-xs text-blue-600 hover:underline"
        >
          <Plus className="h-3 w-3" />
          Add lot
        </button>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="source" className="text-xs">Recall Source *</Label>
        <Input
          id="source"
          value={source}
          onChange={(e) => setSource(e.target.value)}
          placeholder="e.g. Supplier notification, Internal quality check"
          className="h-9 text-sm"
          required
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="reason" className="text-xs">Reason / Description *</Label>
        <Textarea
          id="reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Describe why this recall is being initiated (min 10 characters)"
          rows={3}
          className="text-sm resize-none"
          required
        />
        <p className="text-[10px] text-muted-foreground">{reason.trim().length} chars (min 10)</p>
      </div>

      <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2">
        <p className="text-xs text-amber-800 font-medium">Warning</p>
        <p className="text-xs text-amber-700 mt-0.5">
          Initiating a recall will immediately set the affected lot(s) to RECALLED status.
          They will be excluded from all future FEFO suggestions.
        </p>
      </div>

      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={saving} className="text-xs">
          {saving ? 'Creating...' : 'Initiate Recall'}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="text-xs"
          onClick={() => router.back()}
          disabled={saving}
        >
          Cancel
        </Button>
      </div>
    </form>
  )
}
