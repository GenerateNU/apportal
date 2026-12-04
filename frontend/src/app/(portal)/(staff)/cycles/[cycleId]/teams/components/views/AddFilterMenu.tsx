'use client'

import { useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import type { FilterTarget } from '@/lib/candidate-views/filters'

// A searchable list of fields to filter on.
export function AddFilterMenu({
  label = 'Add filter',
  targets,
  inUse,
  onPick,
}: {
  label?: string
  targets: FilterTarget[]
  inUse: (t: FilterTarget) => boolean
  onPick: (t: FilterTarget) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const shown = targets.filter((t) => !q || t.label.toLowerCase().includes(q))
  const groups = [...new Set(shown.map((t) => t.group))]

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) setQuery('')
      }}
    >
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-8">
          <Plus size={14} /> {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        <div className="flex items-center gap-2 border-b border-gray-200 px-3">
          <Search size={14} className="text-text-subtle" aria-hidden />
          <input
            autoFocus
            aria-label="Search fields"
            placeholder="Filter by…"
            className="h-9 flex-1 bg-transparent text-sm outline-none"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="max-h-72 overflow-y-auto py-1">
          {groups.length === 0 && (
            <p className="text-text-muted px-3 py-2 text-sm">
              No matching fields
            </p>
          )}
          {groups.map((g) => (
            <div key={g} role="group" aria-label={g} className="py-1">
              <p className="text-text-subtle px-3 pb-1 text-[11px] font-medium tracking-wide uppercase">
                {g}
              </p>
              {shown
                .filter((t) => t.group === g)
                .map((t) => {
                  const used = inUse(t)
                  return (
                    <button
                      key={t.id}
                      type="button"
                      disabled={used}
                      onClick={() => {
                        onPick(t)
                        setOpen(false)
                        setQuery('')
                      }}
                      className="text-ink flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-sm hover:bg-gray-50 disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent"
                    >
                      <span className="truncate">{t.label}</span>
                      {used && (
                        <span className="text-text-subtle shrink-0 text-xs">
                          Added
                        </span>
                      )}
                    </button>
                  )
                })}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
