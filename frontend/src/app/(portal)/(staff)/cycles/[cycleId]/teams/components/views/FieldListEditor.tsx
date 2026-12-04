'use client'

import { ArrowDown, ArrowUp, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { MAX_COLUMNS } from '@/lib/candidate-views/config'
import type { FieldOption } from '@/lib/candidate-views/fields'
import { FieldSelect } from './FieldSelect'

export function move<T>(list: T[], i: number, by: number): T[] {
  const j = i + by
  if (j < 0 || j >= list.length) return list
  const next = [...list]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

// A view's ordered columns: table columns, or the details on each card.
export function FieldListEditor({
  catalog,
  value,
  onChange,
  pinned,
}: {
  catalog: FieldOption[]
  value: string[]
  onChange: (next: string[]) => void
  // Kept in the list but not removable here, e.g. a kanban's group_by.
  pinned?: string
}) {
  const chosen = new Set(value)
  const remaining = catalog.filter((f) => f.showable && !chosen.has(f.key))
  const labelOf = (k: string) =>
    catalog.find((c) => c.key === k)?.label ?? 'Unavailable field'

  return (
    <div className="flex flex-col gap-2">
      {value.length > 0 && (
        <ol className="border border-gray-200">
          {value.map((f, i) => (
            <li
              key={f}
              className="flex items-center gap-2 px-3 py-1.5 not-first:border-t not-first:border-gray-200"
            >
              <span className="text-ink min-w-0 flex-1 truncate text-sm">
                {labelOf(f)}
              </span>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={`Move ${labelOf(f)} up`}
                disabled={i === 0}
                onClick={() => onChange(move(value, i, -1))}
              >
                <ArrowUp size={14} />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={`Move ${labelOf(f)} down`}
                disabled={i === value.length - 1}
                onClick={() => onChange(move(value, i, 1))}
              >
                <ArrowDown size={14} />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={`Remove ${labelOf(f)}`}
                disabled={f === pinned}
                onClick={() => onChange(value.filter((_, j) => j !== i))}
              >
                <X size={14} />
              </Button>
            </li>
          ))}
        </ol>
      )}
      {value.length < MAX_COLUMNS && remaining.length > 0 && (
        <FieldSelect
          label="Add a field"
          placeholder="Add a field…"
          options={remaining}
          value={undefined}
          onChange={(key) => onChange([...value, key])}
        />
      )}
    </div>
  )
}
