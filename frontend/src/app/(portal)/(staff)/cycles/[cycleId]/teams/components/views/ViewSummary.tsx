'use client'

import { useState, type ReactNode } from 'react'
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Columns3,
  Users,
} from 'lucide-react'
import type {
  FilterSummary,
  LayoutSummary,
} from '@/lib/candidate-views/describe'

const COLLAPSED = 4

// A read-only filter, styled like the applicants page's editable chips.
export function FilterPill({ field, op, value }: FilterSummary) {
  return (
    <span
      title={`${field} ${op} ${value}`}
      className="inline-flex h-6 items-stretch overflow-hidden rounded-md border border-gray-200 bg-gray-50 text-[11px]"
    >
      <span className="text-text-default flex max-w-[11rem] items-center px-1.5">
        <span className="truncate">{field}</span>
      </span>
      <span className="text-text-muted flex items-center border-l border-gray-200 px-1.5">
        {op}
      </span>
      <span className="text-text-default flex max-w-[12rem] items-center border-l border-gray-200 px-1.5">
        <span className="truncate">{value}</span>
      </span>
    </span>
  )
}

function Fact({
  icon,
  label,
  value,
  title,
}: {
  icon: ReactNode
  label: string
  value: string
  title?: string
}) {
  return (
    <span title={title} className="flex items-center gap-1.5">
      <span className="text-text-subtle" aria-hidden>
        {icon}
      </span>
      <span className="text-text-muted">{label}</span>
      <span className="text-ink font-medium">{value}</span>
    </span>
  )
}

// Who's in a saved view and how it's laid out, so a lead switching to it knows what they're looking at.
export function ViewSummary({
  filters,
  layout,
  count,
}: {
  filters: FilterSummary[]
  layout: LayoutSummary
  count?: number
}) {
  const [expanded, setExpanded] = useState(false)
  const shown = expanded ? filters : filters.slice(0, COLLAPSED)
  const hidden = filters.length - shown.length
  const toggle =
    'text-text-muted hover:text-text-default h-6 rounded-md px-1.5 text-[11px] transition-colors hover:bg-gray-100'
  const SortIcon = layout.sort?.desc ? ArrowDownWideNarrow : ArrowUpNarrowWide

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
      {count !== undefined && (
        <span className="text-ink flex items-center gap-1.5 font-medium tabular-nums">
          <Users size={13} className="text-text-subtle" aria-hidden />
          {count} {count === 1 ? 'candidate' : 'candidates'}
        </span>
      )}
      {filters.length === 0 ? (
        <span className="text-text-muted">
          No filters, showing everyone in Decisions
        </span>
      ) : (
        <ul
          aria-label="Filters"
          className="flex flex-wrap items-center gap-1.5"
        >
          {shown.map((f, i) => (
            <li key={i} className="flex">
              <FilterPill {...f} />
            </li>
          ))}
          {filters.length > COLLAPSED && (
            <li className="flex">
              <button
                type="button"
                className={toggle}
                aria-expanded={expanded}
                onClick={() => setExpanded((e) => !e)}
              >
                {expanded ? 'Show less' : `+${hidden} more`}
              </button>
            </li>
          )}
        </ul>
      )}
      {(layout.groupBy || layout.sort) && (
        <span className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:ml-auto">
          {layout.groupBy && (
            <Fact
              icon={<Columns3 size={13} />}
              label="Grouped by"
              value={layout.groupBy}
            />
          )}
          {layout.sort && (
            <Fact
              icon={<SortIcon size={13} />}
              label="Sorted by"
              value={layout.sort.field}
              title={layout.sort.desc ? 'Highest first' : 'Lowest first'}
            />
          )}
        </span>
      )}
    </div>
  )
}
