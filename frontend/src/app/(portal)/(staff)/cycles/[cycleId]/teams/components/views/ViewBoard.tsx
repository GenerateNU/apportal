'use client'

import type { ApplicationSummary, CycleTag } from '@/lib/api/types'
import type { ColumnValues, Lane } from '@/lib/candidate-views/board'
import type { FieldOption } from '@/lib/candidate-views/fields'
import type { ListAction } from '../AddToMyList'
import { CandidateCard } from './CandidateCard'

export function ViewBoard({
  lanes,
  byId,
  columns,
  fields,
  tagById,
  listAction,
  onOpen,
}: {
  lanes: Lane[]
  byId: Map<string, ApplicationSummary>
  columns: ColumnValues
  fields: FieldOption[]
  tagById: Map<string, CycleTag>
  listAction?: ListAction
  onOpen: (id: string) => void
}) {
  return (
    <div
      className="grid min-h-0 gap-3 overflow-x-auto pb-2"
      style={{
        gridTemplateColumns: `repeat(${Math.max(lanes.length, 1)}, minmax(14rem, 1fr))`,
      }}
    >
      {lanes.map((lane) => (
        <section
          key={lane.key}
          aria-label={lane.label}
          className="flex min-w-0 flex-col gap-2"
        >
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-ink truncate bg-gray-100 px-2 py-0.5 text-xs font-medium">
              {lane.label}
            </span>
            <span className="text-text-subtle text-xs tabular-nums">
              {lane.appIds.length}
            </span>
          </div>
          <div className="flex max-h-[65vh] flex-col gap-2 overflow-y-auto">
            {lane.appIds.length === 0 ? (
              <p className="text-text-faint border border-dashed border-gray-200 px-3 py-4 text-center text-xs">
                No one
              </p>
            ) : (
              lane.appIds.map((id) => {
                const app = byId.get(id)
                return app ? (
                  <CandidateCard
                    key={id}
                    app={app}
                    fields={fields}
                    values={columns[id]}
                    tagById={tagById}
                    listAction={listAction}
                    onOpen={onOpen}
                  />
                ) : null
              })
            )}
          </div>
        </section>
      ))}
    </div>
  )
}
