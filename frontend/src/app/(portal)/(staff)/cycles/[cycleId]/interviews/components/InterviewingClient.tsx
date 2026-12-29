'use client'

import { ReviewSharing } from '../../components/ReviewSharing'
import { ReturnerBadge } from '@/components/ReturnerBadge'
import { useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { ArrowRight, Check, Video } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { NextStepBar } from '@/components/ui/next-step-bar'
import { DueLine } from '@/components/ui/due-line'
import { EmptyState } from '@/components/ui/empty-state'
import { LoadingText } from '@/components/ui/loading-text'
import { PageHeader } from '@/components/ui/page-header'
import { PAGE_SHELL } from '@/components/ui/page-shell'
import { SegmentedTabs } from '@/components/ui/segmented-tabs'
import { TABLE_FRAME, TABLE_ROW } from '@/components/ui/table-styles'
import type { ApplicationStage } from '@/lib/api/types'
import { useCycleScope } from '@/hooks/useCycleScope'
import {
  type InterviewEntry,
  useInterviewBoard,
  conductHref,
  interviewLabel,
} from '@/lib/queries/interview-board'
import { useCurrentUser } from '@/lib/queries/users'
import { cn } from '@/lib/utils'
import { formatDeadline } from '@/lib/deadline'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useToast } from '@/components/ui/toast'
import { apiErrorDetail } from '@/lib/api/client'
import {
  dueAt,
  released,
  stepConfig,
  useCycleSteps,
  useWorkflow,
  useWorkflowMutations,
} from '@/lib/queries/workflow'
import { queryKeys } from '@/lib/queries/keys'
import { ApplicationDetail } from '@/app/(portal)/(staff)/cycles/[cycleId]/applicants/components/ApplicationDetail'
import { TASK_STATE } from '@/app/(portal)/(staff)/my-work/useMyTasks'

type TaskState = keyof typeof TASK_STATE
import {
  EditableDue,
  interviewStatus,
  useInterviewSetup,
} from '../../assign-interviewers/components/InterviewAssignClient'
import { TruncatedText } from '@/components/ui/truncated-name'
import { useCycleHref } from '@/hooks/useCycleHref'
import { UnderlineTabs } from '@/components/ui/underline-tabs'
import { RatingsByInterviewer, ratingBar } from './RatingsByInterviewer'
import { StopRowClick } from '../../components/PositionList'
import {
  ListHead,
  PEOPLE_GRID,
  Ratio,
  ViewCell,
  WorkBadge,
} from '../../components/ProgressCells'

type View = 'everyone' | 'mine'

function useDue(cycleId: string) {
  const { data: workflow } = useWorkflow(cycleId)
  return (
    roleId: string,
    field: 'interview_closes_at' | 'interview_review_closes_at'
  ) => {
    const raw = dueAt(
      workflow,
      'interviews',
      roleId,
      field === 'interview_closes_at' ? 'interviewer' : 'recording_reviewer'
    )
    return raw ? new Date(raw) : null
  }
}

function Progress({
  done,
  total,
  thin = false,
}: {
  done: number
  total: number
  thin?: boolean
}) {
  return (
    <span className={cn('block w-full bg-gray-100', thin ? 'h-1' : 'h-1.5')}>
      <span
        className="bg-ink block h-full transition-[width]"
        style={{ width: `${total ? (done / total) * 100 : 0}%` }}
      />
    </span>
  )
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <span className="font-display text-text-subtle text-[11px] tracking-wider uppercase">
      {children}
    </span>
  )
}

function Tally({
  label,
  done,
  total,
}: {
  label: string
  done: number
  total: number
}) {
  return (
    <div className="flex w-36 flex-col gap-1.5">
      <span className="flex items-baseline justify-between">
        <Label>{label}</Label>
        <span className="text-ink text-sm font-semibold tabular-nums">
          {done}
          <span className="text-text-subtle font-normal"> / {total}</span>
        </span>
      </span>
      <Progress done={done} total={total} />
    </div>
  )
}

export function InterviewingClient() {
  const toCycle = useCycleHref()
  const scope = useCycleScope()
  const cycleId = scope.cycleId
  const { data: board, isLoading } = useInterviewBoard(cycleId, {
    history: true,
  })
  const { data: me } = useCurrentUser()
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()

  const rows = board ?? []
  const myIv = rows.filter((r) =>
    r.interviewers.some((x) => x.nuid === me?.nuid)
  )
  const myRec = rows.filter((r) => r.reviewers.some((x) => x.nuid === me?.nuid))
  const mineDone =
    myIv.filter((r) => r.done).length +
    myRec.filter((r) => r.reviewers.find((x) => x.nuid === me?.nuid)?.done)
      .length
  const mineTotal = myIv.length + myRec.length
  const view: View =
    params.get('view') === 'mine' && mineTotal > 0 ? 'mine' : 'everyone'

  function setView(next: View) {
    const q = new URLSearchParams(params)
    if (next === 'mine') q.set('view', 'mine')
    else q.delete('view')
    router.replace(q.size ? `${pathname}?${q}` : pathname, { scroll: false })
  }

  return (
    <div className={PAGE_SHELL}>
      <PageHeader
        title="Interviews & progress"
        subtitle={
          view === 'mine'
            ? 'Open an interview to see the script, take notes and submit your rating.'
            : "Every interview by opening: who's scheduled, who's done and who's falling behind."
        }
        actions={
          mineTotal > 0 && (
            <div className="flex items-center gap-6">
              {view === 'mine' && (
                <Tally
                  label={mineDone === mineTotal ? 'All done' : 'Done'}
                  done={mineDone}
                  total={mineTotal}
                />
              )}
              <SegmentedTabs
                tabs={[
                  { id: 'everyone', label: 'Everyone' },
                  {
                    id: 'mine',
                    label: 'My interviews',
                    count: mineTotal - mineDone,
                  },
                ]}
                value={view}
                onChange={setView}
              />
            </div>
          )
        }
      />
      {!cycleId ? (
        scope.isLoading ? (
          <LoadingText />
        ) : (
          <EmptyState title="You're not a chief on any cycle yet" />
        )
      ) : isLoading || scope.roles.isLoading ? (
        <LoadingText />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No one is in interviews yet"
          description="Advance applicants on Shortlist, then assign interviewers."
          action={
            <Link
              href={toCycle('/cycle/shortlist')}
              className="text-ink inline-flex items-center gap-1 text-sm font-medium hover:underline"
            >
              Go to Shortlist <ArrowRight size={14} />
            </Link>
          }
        />
      ) : view === 'mine' ? (
        <Mine
          cycleId={cycleId}
          me={me?.nuid ?? ''}
          interviews={myIv}
          recordings={myRec}
          roleIds={scope.roles.roleIds}
          roleLabel={scope.roles.roleLabel}
        />
      ) : (
        <Everyone
          cycleId={cycleId}
          rows={rows}
          roleIds={scope.roles.roleIds}
          roleLabel={scope.roles.roleLabel}
        />
      )}
    </div>
  )
}

function Mine({
  cycleId,
  me,
  interviews,
  recordings,
  roleIds,
  roleLabel,
}: {
  cycleId: string
  me: string
  interviews: InterviewEntry[]
  recordings: InterviewEntry[]
  roleIds: string[]
  roleLabel: (id: string) => string
}) {
  const due = useDue(cycleId)
  const [kind, setKind] = useState<'iv' | 'rec'>(
    interviews.length ? 'iv' : 'rec'
  )
  const sections = [
    ...roleIds.map((id) => ({
      kind: 'iv' as const,
      key: `iv-${id}`,
      title: roleLabel(id),
      date: due(id, 'interview_closes_at'),
      tasks: interviews
        .filter((r) => r.roleId === id)
        .map((r) => ({
          row: r,
          state: (r.done
            ? 'done'
            : r.started
              ? 'draft'
              : r.scheduledAt
                ? 'scheduled'
                : 'todo') as TaskState,
          label: r.done
            ? 'Submitted'
            : r.started
              ? 'In progress'
              : r.scheduledAt
                ? interviewStatus(r)
                : r.requestedAt
                  ? 'Request sent'
                  : 'To be interviewed',
        })),
    })),
    ...roleIds.map((id) => ({
      kind: 'rec' as const,
      key: `rec-${id}`,
      title: roleLabel(id),
      date: due(id, 'interview_review_closes_at'),
      tasks: recordings
        .filter((r) => r.roleId === id)
        .map((r) => {
          const done = !!r.reviewers.find((x) => x.nuid === me)?.done
          return {
            row: r,
            state: (done ? 'done' : r.done ? 'todo' : 'waiting') as TaskState,
            label: done
              ? 'Submitted'
              : r.done
                ? 'To be reviewed'
                : 'Waiting on the interview',
          }
        }),
    })),
  ]
    .map((s) => ({
      ...s,
      tasks: [...s.tasks].sort(
        (a, b) => Number(a.state === 'done') - Number(b.state === 'done')
      ),
    }))
    .filter((s) => s.tasks.length > 0)
  const both = interviews.length > 0 && recordings.length > 0

  return (
    <div className="flex flex-col gap-8">
      {both && (
        <UnderlineTabs
          className="border-b border-gray-200"
          tabs={[
            { id: 'iv', label: 'Interviews' },
            { id: 'rec', label: 'Recording reviews' },
          ]}
          value={kind}
          onChange={setKind}
        />
      )}
      {sections
        .filter((s) => !both || s.kind === kind)
        .map((s) => (
          <section key={s.key} className="flex flex-col gap-4">
            <div className="flex items-end justify-between gap-4">
              <div className="flex flex-col gap-1.5">
                <h2 className="font-display text-ink text-xl font-bold tracking-tight uppercase">
                  {s.title}
                  {s.kind === 'rec' && !both && (
                    <Badge size="sm" className="ml-2 align-middle">
                      Recording reviews
                    </Badge>
                  )}
                </h2>
                {s.date && (
                  <DueLine
                    date={s.date}
                    label={
                      s.kind === 'rec'
                        ? 'Recording reviews due'
                        : 'Interviews due'
                    }
                    icon={s.kind === 'rec' ? Video : undefined}
                  />
                )}
              </div>
              <Label>
                {s.tasks.filter((t) => t.state === 'done').length} of{' '}
                {s.tasks.length} done
              </Label>
            </div>
            <div className={TABLE_FRAME}>
              {s.tasks.map(({ row, state, label }) => (
                <Link
                  key={row.key}
                  href={conductHref(row.applicationId, row.option)}
                  className={cn(
                    'group flex flex-wrap items-center gap-x-6 gap-y-2',
                    TABLE_ROW
                  )}
                >
                  <span className="text-ink min-w-0 flex-1 truncate font-semibold">
                    {interviewLabel(row.name, row.option)}
                  </span>
                  <Badge className={TASK_STATE[state].className}>{label}</Badge>
                </Link>
              ))}
            </div>
          </section>
        ))}
    </div>
  )
}

const STATUS_GROUPS = [
  { label: 'Not scheduled', fill: 'bg-gray-200' },
  { label: 'Request sent', fill: 'bg-gray-300' },
  { label: 'Scheduled', fill: 'bg-gray-400' },
  { label: 'Interviewed', fill: 'bg-ink' },
  { label: 'Reviewed', fill: 'bg-ink' },
]

function statsOf(rows: InterviewEntry[], withRecording: boolean) {
  const watched = (r: InterviewEntry) =>
    r.reviewers.length > 0 && r.reviewers.every((x) => x.done)
  const rank = (r: InterviewEntry) =>
    !r.done
      ? r.scheduledAt || r.started
        ? 2
        : r.requestedAt
          ? 1
          : 0
      : withRecording && watched(r)
        ? 4
        : 3
  const fill = (i: number) =>
    i === 3 && withRecording ? 'bg-gray-600' : STATUS_GROUPS[i].fill
  const groups = STATUS_GROUPS.slice(0, withRecording ? 5 : 4)
    .map((g, i) => ({
      ...g,
      fill: fill(i),
      label: i === 3 && withRecording ? 'Waiting on review' : g.label,
      count: rows.filter((r) => rank(r) === i).length,
    }))
    .reverse()
  return {
    rank,
    fill,
    groups,
    done: rows.filter((r) => r.done).length,
    unscheduled: rows.filter((r) => rank(r) <= 1).length,
    reviews: rows.flatMap((r) => r.reviewers),
    noReviewer: rows.filter((r) => r.reviewers.length === 0).length,
  }
}

function Everyone({
  cycleId,
  rows,
  roleIds,
  roleLabel,
}: {
  cycleId: string
  rows: InterviewEntry[]
  roleIds: string[]
  roleLabel: (id: string) => string
}) {
  const { withRecording } = useInterviewSetup(cycleId)
  const { data: workflow } = useWorkflow(cycleId)
  const toCycle = useCycleHref()
  const [open, setOpen] = useState<string | null>(null)
  const [picked, setPicked] = useState('')
  const [view, setView] = useState<ProgressView>('applicants')
  const withRows = roleIds.filter((id) => rows.some((r) => r.roleId === id))
  const live = withRows.filter((id) => released(workflow, 'interviews', id))
  const selected = withRows.includes(picked) ? picked : (live[0] ?? withRows[0])
  const opened = rows.find((r) => r.applicationId === open)

  return (
    <>
      {withRows.length > 1 && (
        <UnderlineTabs
          className="border-b border-gray-200"
          tabs={withRows.map((id) => ({ id, label: roleLabel(id) }))}
          value={selected}
          onChange={setPicked}
        />
      )}

      {selected && !live.includes(selected) ? (
        <Card padding="none">
          <EmptyState
            className="py-12"
            title={`Interviews for ${roleLabel(selected)} aren't out yet`}
            description="Release them and interviewers' progress shows up here."
            action={
              <Button variant="outline" asChild>
                <Link href={toCycle(`/cycle/assign-interviewers/${selected}`)}>
                  Assign interviewers
                </Link>
              </Button>
            }
          />
        </Card>
      ) : (
        selected && (
          <RoleDetail
            key={selected}
            cycleId={cycleId}
            roleId={selected}
            rows={rows.filter((r) => r.roleId === selected)}
            withRecording={withRecording}
            onOpen={setOpen}
            view={view}
            onView={setView}
          />
        )
      )}

      <MoveOn cycleId={cycleId} rows={rows} withRecording={withRecording} />

      {opened && (
        <ApplicationDetail
          applicant={{
            id: opened.applicationId,
            nuid: opened.applicantNuid,
            fullName: opened.name,
            email: opened.email,
            role: opened.roleId,
            cycleId,
            stage: opened.stage as ApplicationStage,
            submittedAt: opened.submittedAt,
            returner: opened.returner,
            roleReturner: opened.roleReturner,
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  )
}

type ProgressView = 'applicants' | 'interviewers' | 'reviewers' | 'ratings'

function RoleDetail({
  cycleId,
  roleId,
  rows,
  withRecording,
  onOpen,
  view: picked,
  onView,
}: {
  cycleId: string
  roleId: string
  rows: InterviewEntry[]
  withRecording: boolean
  onOpen: (applicationId: string) => void
  view: ProgressView
  onView: (view: ProgressView) => void
}) {
  const view = picked === 'reviewers' && !withRecording ? 'applicants' : picked
  const s = statsOf(rows, withRecording)
  const { rank } = s
  const reviewed = s.reviews.filter((x) => x.done).length
  const applicants = [...rows].sort(
    (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)
  )

  const tallyOf = (kind: 'iv' | 'rec') => {
    const map = new Map<string, PersonLoad>()
    for (const r of rows)
      for (const x of kind === 'iv' ? r.interviewers : r.reviewers) {
        const p = map.get(x.nuid) ?? {
          nuid: x.nuid,
          name: x.name,
          done: 0,
          booked: 0,
          total: 0,
        }
        p.total++
        if (kind === 'iv' ? r.done : x.done) p.done++
        else if (kind === 'iv' && (r.scheduledAt || r.started)) p.booked++
        map.set(x.nuid, p)
      }
    return [...map.values()].sort(
      (a, b) =>
        a.done / a.total - b.done / b.total || a.name.localeCompare(b.name)
    )
  }

  const interviewers = tallyOf('iv')
  const reviewers = tallyOf('rec')

  return (
    <div className="flex flex-col gap-6">
      <div
        role="tablist"
        className={cn(
          'grid border border-gray-200 bg-white',
          withRecording ? 'sm:grid-cols-4' : 'sm:grid-cols-3'
        )}
      >
        <ViewCell
          active={view === 'applicants'}
          onSelect={() => onView('applicants')}
          title="Applicants"
          value={<span className="font-semibold">{rows.length}</span>}
          foot={
            s.unscheduled > 0 ? (
              <span className="text-ink font-semibold">
                {s.unscheduled} not scheduled
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <Check size={12} strokeWidth={3} />
                All scheduled
              </span>
            )
          }
        />
        <ViewCell
          active={view === 'interviewers'}
          onSelect={() => onView('interviewers')}
          title="Interviewers"
          value={
            <Ratio done={s.done} total={rows.length} unit="interviews done" />
          }
          bar={s.groups}
          foot={
            <StopRowClick>
              <EditableDue
                cycleId={cycleId}
                roleId={roleId}
                field="interview_closes_at"
                label="Due"
                short
              />
            </StopRowClick>
          }
        />
        {withRecording && (
          <ViewCell
            active={view === 'reviewers'}
            onSelect={() => onView('reviewers')}
            title="Recording reviewers"
            value={
              <Ratio
                done={reviewed}
                total={s.reviews.length}
                unit="reviews in"
              />
            }
            bar={[
              { label: 'Reviewed', fill: 'bg-ink', count: reviewed },
              {
                label: 'Not reviewed',
                fill: 'bg-gray-200',
                count: s.reviews.length - reviewed,
              },
            ]}
            foot={
              <>
                <StopRowClick>
                  <EditableDue
                    cycleId={cycleId}
                    roleId={roleId}
                    field="interview_review_closes_at"
                    label="Due"
                    short
                  />
                </StopRowClick>
                {s.noReviewer > 0 && (
                  <span className="text-ink font-semibold">
                    {s.noReviewer} without a reviewer
                  </span>
                )}
              </>
            }
          />
        )}
        <ViewCell
          active={view === 'ratings'}
          onSelect={() => onView('ratings')}
          title="Ratings"
          value={
            <Ratio
              done={rows.filter((r) => r.rating).length}
              total={rows.length}
              unit="rated"
            />
          }
          bar={ratingBar(rows)}
          foot={<span>By interviewer</span>}
        />
      </div>
      {withRecording && (
        <ReviewSharing cycleId={cycleId} roleId={roleId} kind="recording" />
      )}

      {view === 'ratings' ? (
        <RatingsByInterviewer rows={rows} onOpen={onOpen} />
      ) : view === 'applicants' ? (
        <Card padding="none">
          <ListHead>
            <span className="w-44">Applicant</span>
            <span className="flex-1">Interviewer</span>
            <span>Status</span>
          </ListHead>
          <div className="max-h-[45vh] overflow-y-auto">
            {applicants.map((r) => (
              <button
                key={r.key}
                type="button"
                onClick={() => onOpen(r.applicationId)}
                className="flex w-full items-center gap-4 border-b border-gray-100 px-5 py-2.5 text-left transition-colors last:border-b-0 hover:bg-gray-50"
              >
                <span className="text-ink flex w-44 shrink-0 items-center gap-1.5 text-sm font-medium">
                  <span className="truncate">
                    {interviewLabel(r.name, r.option)}
                  </span>
                  {r.returner && (
                    <ReturnerBadge
                      kind={r.returnerKind}
                      sameRole={r.roleReturner}
                    />
                  )}
                </span>
                {r.interviewers.length ? (
                  <TruncatedText
                    text={r.interviewers.map((x) => x.name).join(', ')}
                    className="text-text-muted text-sm"
                    wrapperClassName="min-w-0 flex-1"
                  />
                ) : (
                  <span className="text-text-muted min-w-0 flex-1 truncate text-sm">
                    No interviewers yet
                  </span>
                )}
                <InterviewBadge r={r} withRecording={withRecording} />
              </button>
            ))}
          </div>
        </Card>
      ) : (
        <Card padding="none">
          <ListHead className={PEOPLE_GRID}>
            <span>{view === 'interviewers' ? 'Interviewer' : 'Reviewer'}</span>
            <span>Progress</span>
            <span className="text-right">Done</span>
            <span>Status</span>
          </ListHead>
          <LoadBars
            people={view === 'interviewers' ? interviewers : reviewers}
            booked={view === 'interviewers'}
          />
        </Card>
      )}
    </div>
  )
}

function InterviewBadge({
  r,
  withRecording,
}: {
  r: InterviewEntry
  withRecording: boolean
}) {
  if (r.done && withRecording) {
    if (r.reviewers.length === 0)
      return <Badge className="bg-red-50 text-red-700">Needs reviewer</Badge>
    const left = r.reviewers.filter((x) => !x.done).length
    return left === 0 ? (
      <Badge className="bg-green-50 text-green-700">Reviewed</Badge>
    ) : (
      <Badge className="bg-violet-50 text-violet-700">
        Waiting on review
        {r.reviewers.length > 1 &&
          ` ${r.reviewers.length - left}/${r.reviewers.length}`}
      </Badge>
    )
  }
  if (r.done)
    return <Badge className="bg-green-50 text-green-700">Interviewed</Badge>
  if (r.started)
    return <Badge className="bg-amber-50 text-amber-700">In progress</Badge>
  if (r.scheduledAt)
    return (
      <span className="flex shrink-0 items-center gap-2">
        <span className="text-text-muted text-xs">
          {formatDeadline(new Date(r.scheduledAt))}
        </span>
        <Badge className="bg-blue-50 text-blue-700">Scheduled</Badge>
      </span>
    )
  if (r.requestedAt)
    return (
      <Badge
        className="bg-amber-50 text-amber-700"
        title={`Request sent ${formatDeadline(new Date(r.requestedAt))}`}
      >
        Request sent
      </Badge>
    )
  return <Badge className="text-text-muted">Not scheduled</Badge>
}

type PersonLoad = {
  nuid: string
  name: string
  done: number
  booked: number
  total: number
}

function LoadBars({
  people,
  booked = false,
}: {
  people: PersonLoad[]
  booked?: boolean
}) {
  const max = Math.max(1, ...people.map((p) => p.total))
  return (
    <div className="flex flex-col gap-3">
      {people.length === 0 ? (
        <span className="text-text-subtle px-5 py-4 text-sm">
          No one assigned yet.
        </span>
      ) : (
        <ul className="flex flex-col gap-2 px-5 py-4">
          {people.map((p) => {
            const left = p.total - p.done - p.booked
            return (
              <li key={p.nuid} className={cn(PEOPLE_GRID, 'text-sm')}>
                <span className="text-ink truncate">{p.name}</span>
                <span
                  className="flex h-2 gap-0.5"
                  style={{ width: `${(p.total / max) * 100}%` }}
                  title={`${p.done} done${booked ? `, ${p.booked} scheduled` : ''}, ${left} not ${booked ? 'scheduled' : 'done'}`}
                >
                  {p.done > 0 && (
                    <span
                      className="bg-ink h-full"
                      style={{ flexGrow: p.done }}
                    />
                  )}
                  {p.booked > 0 && (
                    <span
                      className="h-full bg-gray-400"
                      style={{ flexGrow: p.booked }}
                    />
                  )}
                  {left > 0 && (
                    <span
                      className="h-full bg-gray-200"
                      style={{ flexGrow: left }}
                    />
                  )}
                </span>
                <span className="text-ink text-right text-sm tabular-nums">
                  {p.done}
                  <span className="text-text-subtle"> / {p.total}</span>
                </span>
                <span className="flex">
                  <WorkBadge
                    state={
                      p.done === p.total
                        ? 'done'
                        : p.done > 0 || p.booked > 0
                          ? 'in_progress'
                          : 'not_started'
                    }
                  />
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function MoveOn({
  cycleId,
  rows,
  withRecording,
}: {
  cycleId: string
  rows: InterviewEntry[]
  withRecording: boolean
}) {
  const { data: steps = [], isLoading: stepsLoading } = useCycleSteps(cycleId)
  const { advance } = useWorkflowMutations(cycleId)
  const queryClient = useQueryClient()
  const toast = useToast()
  const [confirm, setConfirm] = useState(false)

  const next = !!stepConfig(steps, 'decisions')?.enabled
  const interviewed = rows.filter((r) => r.done).length
  const reviews = rows.flatMap((r) => r.reviewers)
  const reviewed = reviews.filter((x) => x.done).length
  const needsReviewer = withRecording
    ? rows.filter((r) => r.reviewers.length === 0).length
    : 0
  const ready =
    rows.length > 0 &&
    interviewed === rows.length &&
    (!withRecording || (needsReviewer === 0 && reviewed === reviews.length))

  async function go() {
    try {
      const byRole = new Map<string, string[]>()
      for (const r of rows) {
        const ids = byRole.get(r.roleId) ?? []
        if (!ids.includes(r.applicationId))
          byRole.set(r.roleId, [...ids, r.applicationId])
      }
      for (const [roleId, applicationIds] of byRole)
        await advance.mutateAsync({
          step: 'interviews',
          roleId,
          applicationIds,
        })
      await queryClient.invalidateQueries({
        queryKey: queryKeys.interviewBoard.all,
      })
      setConfirm(false)
      toast(
        next
          ? `Moved ${rows.length} to Decisions. Interviews are done.`
          : 'Interviews are done.'
      )
    } catch (err) {
      toast(apiErrorDetail(err), { variant: 'error' })
    }
  }

  if (rows.length === 0 || stepsLoading) return null

  if (!ready) return null

  return (
    <>
      <NextStepBar
        action={
          <Button size="lg" onClick={() => setConfirm(true)}>
            {next ? (
              <>
                Move {rows.length} to decisions <ArrowRight />
              </>
            ) : (
              'Finish interviews'
            )}
          </Button>
        }
      >
        <Check size={14} className="text-emerald-600" />
        Every interview{withRecording ? ' and recording review' : ''} is in.
      </NextStepBar>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={
          next ? `Move ${rows.length} to Decisions?` : 'Finish interviews?'
        }
        description={
          next
            ? 'Everyone interviewed, across every opening, moves to Decisions.'
            : 'The interview stage is marked done.'
        }
        confirmLabel={next ? 'Move' : 'Finish'}
        pending={advance.isPending}
        onConfirm={go}
      />
    </>
  )
}
