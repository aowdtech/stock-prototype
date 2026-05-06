'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'

interface TransferLine {
  id: string
  itemName: string
  lotNumber: string | null
  qtySent: string
  qtyReceived: string | null
}

interface Props {
  transferId: string
  canShip: boolean
  canReceive: boolean
  canCancel: boolean
  lines: TransferLine[]
}

export default function TransferActions({ transferId, canShip, canReceive, canCancel, lines }: Props) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [receiveMode, setReceiveMode] = useState(false)
  const [receivedQtys, setReceivedQtys] = useState<Record<string, string>>(
    Object.fromEntries(lines.map((l) => [l.id, l.qtySent]))
  )

  const handleShip = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/movements/transfers/${transferId}/ship`, { method: 'POST' })
      const json = await res.json()
      if (!json.ok) {
        const msg = json.error?.message ?? 'Ship failed'
        setError(msg)
        toast.error(msg)
        return
      }
      toast.success('Transfer shipped — stock deducted from source')
      router.refresh()
    } catch {
      const msg = 'Network error'
      setError(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  const handleReceive = async () => {
    setLoading(true)
    setError(null)
    try {
      const payload = {
        lines: lines.map((l) => ({
          transferLineId: l.id,
          qtyReceived: receivedQtys[l.id] ?? l.qtySent,
        })),
      }
      const res = await fetch(`/api/movements/transfers/${transferId}/receive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!json.ok) {
        const msg = json.error?.message ?? 'Receive failed'
        setError(msg)
        toast.error(msg)
        return
      }
      toast.success('Transfer received successfully')
      router.refresh()
    } catch {
      const msg = 'Network error'
      setError(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  const handleCancel = async () => {
    if (!confirm('Cancel this transfer?')) return
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/movements/transfers/${transferId}/cancel`, { method: 'POST' })
      const json = await res.json()
      if (!json.ok) {
        const msg = json.error?.message ?? 'Cancel failed'
        setError(msg)
        toast.error(msg)
        return
      }
      toast.success('Transfer cancelled')
      router.refresh()
    } catch {
      const msg = 'Network error'
      setError(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-3">
      {error && (
        <p className="text-xs text-red-600">{error}</p>
      )}

      {canShip && (
        <Button onClick={handleShip} disabled={loading} className="w-full">
          Ship — Deduct from Source
        </Button>
      )}

      {canReceive && !receiveMode && (
        <Button
          variant="outline"
          onClick={() => setReceiveMode(true)}
          disabled={loading}
          className="w-full"
        >
          Receive at Destination
        </Button>
      )}

      {receiveMode && (
        <div className="space-y-3 border border-gray-200 rounded-lg p-4">
          <p className="text-sm font-medium text-gray-700">Enter quantities received:</p>
          {lines.map((l) => (
            <div key={l.id} className="flex items-center gap-3">
              <div className="flex-1">
                <p className="text-sm text-gray-900">{l.itemName}</p>
                {l.lotNumber && (
                  <p className="text-xs text-gray-500">Lot {l.lotNumber}</p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500">Sent: {l.qtySent}</span>
                <input
                  type="text"
                  value={receivedQtys[l.id] ?? l.qtySent}
                  onChange={(e) =>
                    setReceivedQtys((prev) => ({ ...prev, [l.id]: e.target.value }))
                  }
                  className="w-20 h-8 rounded-md border border-gray-200 px-2 text-sm text-right focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          ))}
          <div className="flex gap-2 pt-2">
            <Button onClick={handleReceive} disabled={loading} size="sm">
              Confirm Receipt
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setReceiveMode(false)}
              disabled={loading}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {canCancel && (
        <Button
          variant="outline"
          onClick={handleCancel}
          disabled={loading}
          className="w-full text-red-600 border-red-200 hover:bg-red-50"
        >
          Cancel Transfer
        </Button>
      )}
    </div>
  )
}
