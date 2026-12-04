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
  omit,
}: {
  catalog: FieldOption[]
  value: string[]
  onChange: (next: string[]) => void
  // Left out of the list and the picker, e.g. a board's group_by, which cards don't repeat.
  omit?: string
}) {
  const shown = value.filter((k) => k !== omit)
  const chosen = new Set(value)
  const remaining = catalog.filter(
    (f) => f.showable && !chosen.has(f.key) && f.key !== omit
  )
  // Reorders and removals act on the visible list; the omitted key keeps its place up front.
  const commit = (next: string[]) =>
    onChange(omit && value.includes(omit) ? [omit, ...next] : next)
  const labelOf = (k: string) =>
    catalog.find((c) => c.key === k)?.label ?? 'Unavailable field'

  const iconButton = 'size-7'
  return (
    <div className="flex flex-col gap-2">
      {shown.length > 0 && (
        <ol className="divide-y divide-gray-200 border border-gray-200">
          {shown.map((f, i) => (
            <li key={f} className="flex items-center gap-1 py-1 pr-1 pl-3">
              <span className="text-text-subtle w-5 text-xs tabular-nums">
                {i + 1}
              </span>
              <span className="text-ink min-w-0 flex-1 truncate text-sm">
                {labelOf(f)}
              </span>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className={iconButton}
                aria-label={`Move ${labelOf(f)} up`}
                disabled={i === 0}
                onClick={() => commit(move(shown, i, -1))}
              >
                <ArrowUp size={14} />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className={iconButton}
                aria-label={`Move ${labelOf(f)} down`}
                disabled={i === shown.length - 1}
                onClick={() => commit(move(shown, i, 1))}
              >
                <ArrowDown size={14} />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className={iconButton}
                aria-label={`Remove ${labelOf(f)}`}
                onClick={() => commit(shown.filter((_, j) => j !== i))}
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
