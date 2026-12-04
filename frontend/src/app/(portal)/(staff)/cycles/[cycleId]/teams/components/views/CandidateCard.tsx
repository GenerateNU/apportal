'use client'

import { TagPill } from '@/components/ui/tag-select'
import type { ApplicationSummary, CycleTag } from '@/lib/api/types'
import {
  formatFieldValue,
  type FieldOption,
} from '@/lib/candidate-views/fields'
import { cn } from '@/lib/utils'
import type { ListAction } from '../AddToMyList'

// One applicant on a view board: name, the view's chosen details, tags.
export function CandidateCard({
  app,
  fields,
  values,
  tagById,
  listAction,
  onOpen,
  accent,
}: {
  // A border-l colour class tying the card to its lane.
  accent?: string
  app: ApplicationSummary
  fields: FieldOption[]
  values: Record<string, unknown> | undefined
  tagById: Map<string, CycleTag>
  listAction?: ListAction
  onOpen: (id: string) => void
}) {
  const tags = app.tag_ids ?? []
  return (
    <div
      className={cn(
        'flex flex-col gap-2 border border-gray-200 bg-white p-3 transition-colors hover:border-gray-300 hover:bg-gray-50',
        accent && `border-l-[3px] ${accent}`
      )}
    >
      <button
        type="button"
        onClick={() => onOpen(app.id)}
        className="flex flex-col gap-1.5 text-left"
      >
        <span className="text-ink truncate text-sm font-medium">
          {app.full_name || app.user_nuid}
        </span>
        {fields.length > 0 && (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-xs">
            {fields.map((f) => (
              <div key={f.key} className="contents">
                <dt className="text-text-muted truncate">{f.label}</dt>
                <dd className="text-ink truncate text-right tabular-nums">
                  {formatFieldValue(f, values?.[f.key])}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {tags.length > 0 && (
          <span className="flex flex-wrap gap-1">
            {tags.map((t) => {
              const tag = tagById.get(t)
              return tag ? <TagPill key={t} tag={tag} /> : null
            })}
          </span>
        )}
      </button>
      {listAction && <span className="flex">{listAction.render(app.id)}</span>}
    </div>
  )
}
