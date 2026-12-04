'use client'

import { Columns3, Rows3 } from 'lucide-react'
import { cn } from '@/lib/utils'

const LAYOUTS = [
  {
    id: 'kanban',
    label: 'Board',
    hint: 'Cards in columns, one column per value of a field',
    Icon: Columns3,
  },
  {
    id: 'table',
    label: 'Table',
    hint: 'One row per candidate, with the fields you pick as columns',
    Icon: Rows3,
  },
] as const

export function LayoutPicker({
  value,
  onChange,
}: {
  value: 'kanban' | 'table'
  onChange: (layout: 'kanban' | 'table') => void
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Layout"
      className="grid gap-2 sm:grid-cols-2"
    >
      {LAYOUTS.map(({ id, label, hint, Icon }) => {
        const on = value === id
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(id)}
            className={cn(
              'flex items-start gap-3 border p-3 text-left transition-colors',
              on
                ? 'border-ink bg-gray-50'
                : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
            )}
          >
            <Icon
              size={18}
              className={cn(
                'mt-0.5 shrink-0',
                on ? 'text-ink' : 'text-text-subtle'
              )}
              aria-hidden
            />
            <span className="flex flex-col gap-0.5">
              <span className="text-ink text-sm font-medium">{label}</span>
              <span className="text-text-muted text-xs">{hint}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
