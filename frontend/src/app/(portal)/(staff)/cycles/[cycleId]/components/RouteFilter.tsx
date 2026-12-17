'use client'

import { Tooltip } from '@/components/Tooltip'
import { cn } from '@/lib/utils'
import type {
  OpeningRoute,
  RoutedApplication,
} from '@/lib/queries/reviewer-pools'

const UNMAPPED = '\u0000unmapped'

// A value left over from another opening means all.
function current(value: string, route: OpeningRoute | undefined) {
  if (value === UNMAPPED) return value
  return route?.options.some((o) => o.option === value) ? value : ''
}

export function routeMatches(
  value: string,
  route: OpeningRoute | undefined,
  routed: RoutedApplication | undefined
) {
  value = current(value, route)
  if (!value) return true
  if (value === UNMAPPED) return !routed
  return !!routed?.options.includes(value)
}

// Pills for each routed option, with how many of its applicants are still short.
export function RouteFilter({
  route,
  rows,
  value,
  onChange,
}: {
  route: OpeningRoute | undefined
  rows: { routed?: RoutedApplication; short: boolean }[]
  value: string
  onChange: (value: string) => void
}) {
  if (!route || route.options.length === 0) return null
  const pills = [
    { value: '', label: 'All' },
    ...route.options.map((o) => ({ value: o.option, label: o.option })),
    { value: UNMAPPED, label: 'Unmapped' },
  ].map((p) => {
    const inPill = rows.filter((r) => routeMatches(p.value, route, r.routed))
    return {
      ...p,
      total: inPill.length,
      short: inPill.filter((r) => r.short).length,
    }
  })
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {pills
        .filter((p) => p.value !== UNMAPPED || p.total > 0)
        .map((p) => (
          <button
            key={p.value}
            type="button"
            onClick={() => onChange(p.value)}
            className={cn(
              'border px-2 py-0.5 text-xs transition-colors',
              current(value, route) === p.value
                ? 'border-ink bg-ink text-white'
                : 'text-text-muted hover:border-ink border-gray-200 bg-white'
            )}
          >
            {p.label}
            <span className="ml-1 tabular-nums opacity-70">
              {p.short > 0 ? `${p.short} short` : p.total}
            </span>
          </button>
        ))}
    </div>
  )
}

export function RouteToggle({
  checked,
  onChange,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <Tooltip label="Auto-assign each applicant only from the groups their answer maps to. Off: anyone on the opening's team.">
      <label className="text-text-muted flex items-center gap-1.5 text-xs">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="accent-ink h-3.5 w-3.5"
        />
        Use routing
      </label>
    </Tooltip>
  )
}
