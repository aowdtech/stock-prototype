'use client'

import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { useCallback } from 'react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Search, X } from 'lucide-react'

interface StockFilterBarProps {
  categories: Array<{ id: string; name: string }>
  branches?: Array<{ id: string; name: string }>
  showBranchFilter?: boolean
}

export function StockFilterBar({
  categories,
  branches,
  showBranchFilter,
}: StockFilterBarProps) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const updateParam = useCallback(
    (key: string, value: string | null) => {
      const params = new URLSearchParams(searchParams.toString())
      if (value) params.set(key, value)
      else params.delete(key)
      params.delete('page')
      router.push(`${pathname}?${params.toString()}`)
    },
    [pathname, router, searchParams],
  )

  function handleSearch(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const q = fd.get('q') as string
    updateParam('q', q || null)
  }

  function clearAll() {
    router.push(pathname)
  }

  const hasFilters = searchParams.toString().length > 0

  return (
    <div className="flex flex-wrap items-center gap-2">
      <form onSubmit={handleSearch} className="relative flex items-center">
        <Search className="absolute left-2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
        <Input
          name="q"
          placeholder="Search SKU, name…"
          defaultValue={searchParams.get('q') ?? ''}
          className="h-8 pl-7 text-xs w-48"
        />
      </form>

      <select
        className="h-8 rounded-md border border-input bg-background px-2 text-xs"
        value={searchParams.get('categoryId') ?? ''}
        onChange={(e) => updateParam('categoryId', e.target.value || null)}
      >
        <option value="">All categories</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>

      <select
        className="h-8 rounded-md border border-input bg-background px-2 text-xs"
        value={searchParams.get('status') ?? ''}
        onChange={(e) => updateParam('status', e.target.value || null)}
      >
        <option value="">All statuses</option>
        <option value="OK">OK</option>
        <option value="LOW">Low</option>
        <option value="OUT">Out</option>
        <option value="EXPIRING">Expiring</option>
        <option value="EXPIRED">Expired</option>
      </select>

      {showBranchFilter && branches && (
        <select
          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
          value={searchParams.get('branchId') ?? ''}
          onChange={(e) => updateParam('branchId', e.target.value || null)}
        >
          <option value="">All branches</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      )}

      <label className="flex items-center gap-1.5 text-xs cursor-pointer select-none">
        <input
          type="checkbox"
          checked={searchParams.get('lotTrackedOnly') === 'true'}
          onChange={(e) => updateParam('lotTrackedOnly', e.target.checked ? 'true' : null)}
          className="rounded"
        />
        Lot-tracked only
      </label>

      {hasFilters && (
        <Button variant="ghost" size="sm" className="h-8 gap-1 text-xs" onClick={clearAll}>
          <X className="h-3 w-3" /> Clear
        </Button>
      )}
    </div>
  )
}
