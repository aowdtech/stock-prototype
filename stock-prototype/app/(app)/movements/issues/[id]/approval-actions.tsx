'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'

export default function ApprovalActions({ issueId }: { issueId: string }) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [rejectMode, setRejectMode] = useState(false)
  const [decisionNote, setDecisionNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  const handleApprove = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/movements/issues/${issueId}/approve`, {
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
      setError('Rejection reason is required')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/movements/issues/${issueId}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decisionNote }),
      })
      const json = await res.json()
      if (!json.ok) {
        setError(json.error?.message ?? 'Rejection failed')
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
    <div className="mt-3 space-y-2">
      {error && (
        <p className="text-xs text-red-600">{error}</p>
      )}
      {rejectMode && (
        <div>
          <textarea
            value={decisionNote}
            onChange={(e) => setDecisionNote(e.target.value)}
            rows={2}
            placeholder="Rejection reason (required)..."
            className="w-full rounded-md border border-amber-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 bg-white"
          />
        </div>
      )}
      <div className="flex gap-2">
        <Button
          size="sm"
          onClick={handleApprove}
          disabled={loading}
          className="bg-green-600 hover:bg-green-700 text-white"
        >
          Approve & Post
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
              onClick={() => {
                setRejectMode(false)
                setDecisionNote('')
              }}
              disabled={loading}
            >
              Cancel
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
