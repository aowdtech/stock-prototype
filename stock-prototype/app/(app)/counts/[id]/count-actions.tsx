'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'

interface Props {
  sessionId: string
  status: string
  canCount: boolean
  canSubmit: boolean
  canApprove: boolean
}

export default function CountActions({ sessionId, canCount, canSubmit, canApprove }: Props) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [decisionNote, setDecisionNote] = useState('')
  const [rejectMode, setRejectMode] = useState(false)

  const handleSubmit = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/counts/${sessionId}/submit`, { method: 'POST' })
      const json = await res.json()
      if (!json.ok) {
        setError(json.error?.message ?? 'Submit failed')
        return
      }
      router.refresh()
    } catch {
      setError('Network error')
    } finally {
      setLoading(false)
    }
  }

  const handleApprove = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/counts/${sessionId}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decisionNote: decisionNote || undefined }),
      })
      const json = await res.json()
      if (!json.ok) {
        setError(json.error?.message ?? 'Approval failed')
        return
      }
      router.refresh()
    } catch {
      setError('Network error')
    } finally {
      setLoading(false)
    }
  }

  const handleReject = async () => {
    if (!decisionNote.trim()) {
      setError('Rejection reason required')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/counts/${sessionId}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decisionNote }),
      })
      const json = await res.json()
      if (!json.ok) {
        setError(json.error?.message ?? 'Reject failed')
        return
      }
      router.refresh()
    } catch {
      setError('Network error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-2 mt-3">
      {error && <p className="text-xs text-red-600">{error}</p>}

      {canSubmit && (
        <Button size="sm" onClick={handleSubmit} disabled={loading}>
          Submit for Approval
        </Button>
      )}

      {canCount && !canSubmit && (
        <p className="text-xs text-gray-500">Count all lines before submitting.</p>
      )}

      {canApprove && (
        <div className="space-y-2">
          {rejectMode && (
            <textarea
              value={decisionNote}
              onChange={(e) => setDecisionNote(e.target.value)}
              rows={2}
              placeholder="Rejection reason (required)..."
              className="w-full rounded-md border border-amber-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 bg-white"
            />
          )}
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={handleApprove}
              disabled={loading}
              className="bg-green-600 hover:bg-green-700 text-white"
            >
              Approve & Post Adjustments
            </Button>
            {!rejectMode ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setRejectMode(true)}
                disabled={loading}
                className="border-red-300 text-red-600 hover:bg-red-50"
              >
                Reject
              </Button>
            ) : (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleReject}
                  disabled={loading}
                  className="border-red-300 text-red-600 hover:bg-red-50"
                >
                  Confirm Rejection
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => { setRejectMode(false); setDecisionNote('') }}
                  disabled={loading}
                >
                  Cancel
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
