'use client'

import { useMemo, useState } from 'react'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { describeFilters, describeLayout } from '@/lib/candidate-views/describe'
import type { CandidateView } from '@/lib/queries/candidate-views'
import { useInterviewForm } from '@/lib/queries/interview-forms'
import { useQuestions } from '@/lib/queries/questions'
import { useCycleTags } from '@/lib/queries/tags'
import { ApplicationDetail } from '@/app/(portal)/(staff)/cycles/[cycleId]/applicants/components/ApplicationDetail'
import type { ListAction } from '../AddToMyList'
import { useViewData } from './useViewData'
import { useViewFields } from './useViewFields'
import { ViewBoard } from './ViewBoard'
import { ViewSummary } from './ViewSummary'
import { ViewTable } from './ViewTable'

export function SavedViewContent({
  view,
  cycleId,
  roleId,
  search,
  listAction,
  fullPageHref,
}: {
  view: CandidateView
  cycleId: string
  roleId: string
  search: string
  listAction?: ListAction
  fullPageHref?: (applicationId: string) => string
}) {
  const { config } = view
  const catalog = useViewFields(cycleId, roleId)
  const data = useViewData({
    cycleId,
    roleId,
    config,
    fields: catalog,
    search,
  })
  const kanban = config.layout === 'kanban'
  // Locked columns (other teams' picks, for a blind lead) are left out; cards skip the lane's own field.
  const fields = useMemo(
    () =>
      config.columns
        .filter((k) => !data.locked.has(k))
        .filter((k) => !(kanban && k === config.group_by))
        .map((k) => catalog.find((c) => c.key === k))
        .filter((f) => !!f),
    [config.columns, config.group_by, kanban, data.locked, catalog]
  )
  const { data: tags = [] } = useCycleTags(cycleId)
  const tagById = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags])
  const [open, setOpen] = useState<string | null>(null)
  const { data: form } = useInterviewForm(cycleId, roleId)
  const { data: questions = [] } = useQuestions(cycleId, roleId)
  const summary = (
    <ViewSummary
      filters={describeFilters(config, {
        interviewQuestions: form?.questions ?? [],
        questions,
        sections: form?.sections ?? [],
        tags,
      })}
      layout={describeLayout(config, catalog)}
      count={data.isLoading || data.isError ? undefined : data.byId.size}
    />
  )
  const opened = open ? data.byId.get(open) : undefined

  let content: React.ReactNode
  if (data.isLoading) {
    content = (
      <div role="status" aria-label="Loading" className="flex flex-col gap-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    )
  } else if (data.isError) {
    content = (
      <EmptyState
        title="Couldn't load this view"
        description="One of its filters may refer to something that's since been deleted. A chief can edit the view to fix it."
      />
    )
  } else if (data.byId.size === 0 && !kanban) {
    content = (
      <EmptyState
        title={search ? 'No one matches' : 'No one fits this view yet'}
      />
    )
  } else if (kanban) {
    content = (
      <ViewBoard
        lanes={data.lanes}
        groupField={catalog.find((f) => f.key === config.group_by)}
        byId={data.byId}
        columns={data.columns}
        fields={fields}
        tagById={tagById}
        listAction={listAction}
        onOpen={setOpen}
      />
    )
  } else {
    content = (
      <ViewTable
        rows={data.rows}
        columns={data.columns}
        fields={fields}
        tagById={tagById}
        listAction={listAction}
        onOpen={setOpen}
      />
    )
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {summary}
      {content}
      {opened && (
        <ApplicationDetail
          applicant={{
            id: opened.id,
            nuid: opened.user_nuid,
            fullName: opened.full_name,
            email: opened.email,
            role: opened.role_id,
            cycleId,
            stage: opened.stage,
            submittedAt: opened.submitted_at,
            returner: !!opened.returner,
            roleReturner: !!opened.role_returner,
          }}
          fullPageHref={fullPageHref?.(opened.id)}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  )
}
