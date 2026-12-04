'use client'

import { ListFilter } from 'lucide-react'

// What a saved view shows, so a lead switching to it knows who's in it and why.
export function ViewSummary({
  filters,
  layout,
  count,
}: {
  filters: string[]
  layout: string[]
  count?: number
}) {
  return (
    <div className="flex flex-col gap-1.5 border border-gray-200 bg-gray-50 px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-text-muted flex items-center gap-1 font-medium">
          <ListFilter size={12} aria-hidden />
          Filters
        </span>
        {filters.length === 0 ? (
          <span className="text-text-muted">
            None — everyone in Decisions for this position
          </span>
        ) : (
          <ul className="contents">
            {filters.map((f, i) => (
              <li
                key={i}
                className="text-ink border border-gray-200 bg-white px-2 py-0.5"
              >
                {f}
              </li>
            ))}
          </ul>
        )}
      </div>
      {(layout.length > 0 || count !== undefined) && (
        <p className="text-text-muted">
          {[
            ...(count !== undefined
              ? [`${count} ${count === 1 ? 'candidate' : 'candidates'}`]
              : []),
            ...layout,
          ].join(' · ')}
        </p>
      )}
    </div>
  )
}
