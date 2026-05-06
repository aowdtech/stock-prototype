'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'

interface Props {
  recallId: string
}

export function ResolveForm({ recallId }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function handleResolve(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    if (note.trim().length < 10) {
      setError('Resolution note must be at least 10 characters')
      return
    }
    setSaving(true)
    try {
      const res = await fetch(`/api/recall/${recallId}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resolutionNote: note.trim() }),
      })
      const json = await res.json()
      if (!json.ok) {
        const msg = json.error?.message ?? 'Failed to resolve recall'
        setError(msg)
        toast.error(msg)
        return
      }
      toast.success('Recall resolved')
      router.refresh()
      setOpen(false)
    } catch {
      const msg = 'Network error. Please try again.'
      setError(msg)
      toast.error(msg)
    } finally {
      setSaving(false)
    }
  }

  if (!open) {
    return (
      <Button
        variant="outline"
        size="sm"
        className="text-xs"
        onClick={() => setOpen(true)}
      >
        Resolve Recall
      </Button>
    )
  }

  return (
    <form onSubmit={handleResolve} className="rounded-md border p-4 space-y-3 max-w-md">
      <p className="text-xs font-medium">Resolve this recall</p>
      {error && (
        <p className="text-xs text-red-600">{error}</p>
      )}
      <div className="space-y-1.5">
        <Label className="text-xs">Resolution note *</Label>
        <Textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Describe the resolution actions taken (min 10 chars)"
          rows={3}
          className="text-sm resize-none"
        />
        <p className="text-[10px] text-muted-foreground">{note.trim().length} chars</p>
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={saving} className="text-xs">
          {saving ? 'Saving...' : 'Confirm Resolution'}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-xs"
          onClick={() => setOpen(false)}
          disabled={saving}
        >
          Cancel
        </Button>
      </div>
    </form>
  )
}
