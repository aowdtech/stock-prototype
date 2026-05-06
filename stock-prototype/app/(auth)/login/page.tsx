'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Sign in' }

const SEEDED_USERS = [
  { email: 'manager@wind.local', label: 'Dr. Suparat M. — Branch Manager' },
  { email: 'officer.cwh@wind.local', label: 'Apinya K. — Central Warehouse' },
  { email: 'officer.ctl@wind.local', label: 'Niran C. — Branch Central' },
  { email: 'officer.tlr@wind.local', label: 'Somchai P. — Branch Thonglor' },
  { email: 'officer.ask@wind.local', label: 'Wanida S. — Branch Asoke' },
]

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!email) return
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      const data = (await res.json()) as { ok: boolean; error?: { message: string } }
      if (!data.ok) {
        setError(data.error?.message ?? 'Login failed')
        return
      }
      router.push('/dashboard')
    } catch {
      setError('Connection error — is the server running?')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded bg-primary text-primary-foreground font-medium text-lg mb-3">
            W
          </div>
          <h1 className="text-base font-medium">WIND Stock</h1>
          <p className="text-[11px] text-muted-foreground mt-0.5">Internal stock management</p>
        </div>

        <div className="rounded-lg border bg-card p-6 shadow-sm">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="text-[11px] font-medium text-muted-foreground block mb-1.5">
                Sign in as
              </label>
              <select
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-8 rounded-md border border-input bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
                required
              >
                <option value="">Select user...</option>
                {SEEDED_USERS.map((u) => (
                  <option key={u.email} value={u.email}>
                    {u.label}
                  </option>
                ))}
              </select>
            </div>

            {error && <p className="text-[11px] text-destructive">{error}</p>}

            <button
              type="submit"
              disabled={loading || !email}
              className="w-full h-8 rounded-md bg-primary text-primary-foreground text-xs font-medium hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              {loading ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <p className="mt-4 text-[10px] text-center text-muted-foreground">
            Prototype mode — no password required
          </p>
        </div>
      </div>
    </div>
  )
}
