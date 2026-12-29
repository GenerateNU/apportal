'use client'

import { Card } from '@/components/ui/card'
import type { InterviewRating } from '@/lib/api/types'
import { type RatingEntry, interviewLabel } from '@/lib/queries/interview-board'
import { RATING_COLORS, RATING_LABEL } from '@/lib/interview-ratings'
import { cn } from '@/lib/utils'
import { ListHead } from '../../components/ProgressCells'

const ORDER: InterviewRating[] = [
  'must_hire',
  'great',
  'good',
  'neutral',
  'do_not_hire',
]

export const RATING_FILL: Record<InterviewRating, string> = {
  must_hire: 'bg-green-600',
  great: 'bg-teal-500',
  good: 'bg-blue-500',
  neutral: 'bg-gray-400',
  do_not_hire: 'bg-red-500',
}

const GRID =
  'grid grid-cols-[minmax(9rem,1.2fr)_repeat(6,minmax(6.5rem,1fr))] gap-x-3'

const OUT = new Set(['rejected', 'withdrawn'])

export function ratingBar(rows: RatingEntry[]) {
  return [
    ...ORDER.map((r) => ({
      label: RATING_LABEL[r],
      fill: RATING_FILL[r],
      count: rows.filter((x) => x.rating === r).length,
    })),
    {
      label: 'Not rated',
      fill: 'bg-gray-200',
      count: rows.filter((x) => !x.rating).length,
    },
  ]
}

export function RatingsByInterviewer({
  rows,
  onOpen,
}: {
  rows: RatingEntry[]
  onOpen: (applicationId: string) => void
}) {
  const people = new Map<string, { name: string; rows: RatingEntry[] }>()
  for (const r of rows)
    for (const x of r.interviewers) {
      const p = people.get(x.nuid) ?? { name: x.name, rows: [] }
      p.rows.push(r)
      people.set(x.nuid, p)
    }
  const sorted = [...people.entries()].sort(([, a], [, b]) =>
    a.name.localeCompare(b.name)
  )
  const buckets = [...ORDER, null] as const

  return (
    <Card padding="none" className="overflow-x-auto">
      <div className="min-w-220">
        <ListHead className={GRID}>
          <span>Interviewer</span>
          {buckets.map((b) => (
            <span key={b ?? 'none'} className="flex items-center gap-1.5">
              <span
                className={cn(
                  'h-2 w-2 shrink-0 rounded-full',
                  b ? RATING_FILL[b] : 'bg-gray-200'
                )}
              />
              {b ? RATING_LABEL[b] : 'Not rated'}
            </span>
          ))}
        </ListHead>
        {sorted.length === 0 ? (
          <p className="text-text-muted px-5 py-6 text-sm">
            No one has been assigned to interview yet.
          </p>
        ) : (
          <div className="max-h-[60vh] overflow-y-auto">
            {sorted.map(([nuid, p]) => (
              <div
                key={nuid}
                className={cn(
                  GRID,
                  'items-start border-b border-gray-100 px-5 py-3 last:border-b-0'
                )}
              >
                <span className="flex flex-col">
                  <span className="text-ink truncate text-sm font-medium">
                    {p.name}
                  </span>
                  <span className="text-text-muted text-xs">
                    {p.rows.filter((r) => r.rating).length} of {p.rows.length}{' '}
                    rated
                  </span>
                </span>
                {buckets.map((b) => (
                  <span key={b ?? 'none'} className="flex flex-col gap-1">
                    {p.rows
                      .filter((r) => (r.rating ?? null) === b)
                      .sort((x, y) => x.name.localeCompare(y.name))
                      .map((r) => (
                        <button
                          key={r.key}
                          type="button"
                          onClick={() => onOpen(r.applicationId)}
                          title={
                            OUT.has(r.stage)
                              ? `${interviewLabel(r.name, r.option)} (${r.stage})`
                              : r.done || !b
                                ? interviewLabel(r.name, r.option)
                                : `${interviewLabel(r.name, r.option)} (not submitted)`
                          }
                          className={cn(
                            'w-fit max-w-full truncate px-1.5 py-0.5 text-left text-xs transition-opacity hover:opacity-75',
                            b
                              ? cn(RATING_COLORS[b].bg, RATING_COLORS[b].text)
                              : 'text-text-muted bg-gray-50',
                            OUT.has(r.stage) && 'line-through opacity-60',
                            b &&
                              !r.done &&
                              'border border-dashed border-current'
                          )}
                        >
                          {interviewLabel(r.name, r.option)}
                        </button>
                      ))}
                  </span>
                ))}
              </div>
            ))}
          </div>
        )}
        <p className="text-text-muted border-t border-gray-100 px-5 py-2 text-xs">
          Dashed: rated but not submitted. Struck through: rejected or
          withdrawn.
        </p>
      </div>
    </Card>
  )
}
