'use client'

import { TagPill } from '@/components/ui/tag-select'
import { TABLE_FRAME, TABLE_HEAD } from '@/components/ui/table-styles'
import type { ApplicationSummary, CycleTag } from '@/lib/api/types'
import type { ColumnValues } from '@/lib/candidate-views/board'
import {
  formatFieldValue,
  type FieldOption,
} from '@/lib/candidate-views/fields'
import { ratingTone } from '@/lib/candidate-views/colors'
import { cn } from '@/lib/utils'
import type { ListAction } from '../AddToMyList'

export function ViewTable({
  rows,
  columns,
  fields,
  tagById,
  listAction,
  onOpen,
}: {
  rows: ApplicationSummary[]
  columns: ColumnValues
  fields: FieldOption[]
  tagById: Map<string, CycleTag>
  listAction?: ListAction
  onOpen: (id: string) => void
}) {
  return (
    <div className={TABLE_FRAME}>
      <table className="w-full text-sm">
        <thead>
          <tr>
            <th
              className={cn(
                TABLE_HEAD,
                'sticky left-0 z-10 min-w-64 text-left'
              )}
            >
              Applicant
            </th>
            {fields.map((f) => (
              <th
                key={f.key}
                className={cn(TABLE_HEAD, 'max-w-48 min-w-28 text-left')}
                title={f.label}
              >
                <span className="block truncate">{f.label}</span>
              </th>
            ))}
            {listAction && <th className={cn(TABLE_HEAD, 'w-px')} />}
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => (
            <tr
              key={a.id}
              onClick={() => onOpen(a.id)}
              className="group cursor-pointer border-b border-gray-100 last:border-b-0 hover:bg-gray-50"
            >
              <td className="sticky left-0 z-10 bg-white px-4 py-2.5 group-hover:bg-gray-50">
                <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span className="text-ink font-medium">
                    {a.full_name || a.user_nuid}
                  </span>
                  {(a.tag_ids ?? []).map((t) => {
                    const tag = tagById.get(t)
                    return tag ? <TagPill key={t} tag={tag} /> : null
                  })}
                </span>
              </td>
              {fields.map((f) => (
                <td
                  key={f.key}
                  className="text-ink max-w-48 truncate px-4 py-2.5 tabular-nums"
                >
                  <Cell field={f} value={columns[a.id]?.[f.key]} />
                </td>
              ))}
              {listAction && (
                <td
                  className="px-4 py-2.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  {listAction.render(a.id)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// Ratings get their usual colour badge; everything else is plain text.
function Cell({ field, value }: { field: FieldOption; value: unknown }) {
  const text = formatFieldValue(field, value)
  const tone = field.kind === 'rating' ? ratingTone(value) : undefined
  return tone ? (
    <span className={cn('px-2 py-0.5 text-xs font-medium', tone.bg, tone.text)}>
      {text}
    </span>
  ) : (
    text
  )
}
