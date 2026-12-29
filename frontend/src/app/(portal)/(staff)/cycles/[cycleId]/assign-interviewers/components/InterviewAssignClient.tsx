'use client'

import { ReturnerBadge } from '@/components/ReturnerBadge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useSetInterviewRoute } from '@/lib/queries/review-ranking'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Pencil, Plus, Sparkles, Users, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { DueLine } from '@/components/ui/due-line'
import { Tooltip } from '@/components/Tooltip'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { DateTimePicker } from '@/components/ui/datetime-picker'
import { ShortDue } from '../../components/ProgressCells'
import { EmptyState } from '@/components/ui/empty-state'
import { Breadcrumbs } from '@/components/ui/breadcrumbs'
import { DeadlinePicker } from '@/components/ui/deadline-picker'
import { useCycleHref } from '@/hooks/useCycleHref'
import {
  AssignmentBadge,
  PositionList,
  StopRowClick,
} from '../../components/PositionList'
import { LoadingText } from '@/components/ui/loading-text'
import { PageHeader } from '@/components/ui/page-header'
import { PAGE_SHELL } from '@/components/ui/page-shell'
import {
  SearchableSelect,
  type SearchableSelectOption,
} from '@/components/ui/searchable-select'
import { Count } from '@/components/ui/badge'
import { useToast } from '@/components/ui/toast'
import type { InterviewPlan } from '@/generated/model/interviewPlan'
import { useCycleScope } from '@/hooks/useCycleScope'
import { apiErrorDetail } from '@/lib/api/client'
import { formatDeadline } from '@/lib/deadline'
import { useCycleStaff, useStaffAccess } from '@/lib/queries/cycle-staff'
import {
  useInterviewPanelMutations,
  useInterviewPanels,
} from '@/lib/queries/interview-panels'
import { useStaffSlots } from '@/lib/queries/meeting-slots'
import {
  dueAt,
  perApplicant,
  released as isReleased,
  releaseBlocked,
  useCycleSteps,
  useWorkflow,
  useWorkflowMutations,
} from '@/lib/queries/workflow'
import {
  type InterviewEntry,
  type Kind,
  type Person,
  interviewKey,
  useInterviewBoard,
  useInterviewBoardMutations,
} from '@/lib/queries/interview-board'
import {
  type ScriptSummary,
  useInterviewScripts,
  useSetInterviewScript,
} from '@/lib/queries/interview-script'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  useReviewConflicts,
  useRouting,
  useStaffing,
} from '@/lib/queries/reviewer-pools'
import {
  RouteFilter,
  RouteToggle,
  routeMatches,
} from '../../components/RouteFilter'
import { cn } from '@/lib/utils'
import { ConflictsButton } from '../../assign-reviewers/components/ReviewsClient'
import { TruncatedName } from '@/components/ui/truncated-name'

const IN_INTERVIEWS = new Set<string>([
  'interview',
  'interview_scheduled',
  'interview_conducted',
  'interview_review',
])

export function useInterviewSetup(cycleId: string) {
  const { data: steps = [], isLoading } = useCycleSteps(cycleId)
  const recEach = perApplicant(steps, 'interviews', 'recording_reviewer')
  return {
    isLoading,
    ivEach: perApplicant(steps, 'interviews', 'interviewer'),
    withRecording: recEach > 0,
    recEach,
  }
}

export function InterviewAssignClient({ roleId }: { roleId?: string }) {
  const scope = useCycleScope()
  const toCycle = useCycleHref()
  const roleIds = scope.roles.roleIds
  const known = !!roleId && roleIds.includes(roleId)
  const { withRecording } = useInterviewSetup(scope.cycleId)
  return (
    <div className={PAGE_SHELL}>
      <PageHeader
        back={
          roleId && (
            <Breadcrumbs
              items={[
                {
                  label: withRecording
                    ? 'Assign interviewers & reviewers'
                    : 'Assign interviewers',
                  href: toCycle('/cycle/assign-interviewers'),
                },
                { label: known ? scope.roles.roleLabel(roleId) : '' },
              ]}
            />
          )
        }
        title={
          known
            ? scope.roles.roleLabel(roleId)
            : withRecording
              ? 'Assign interviewers & reviewers'
              : 'Assign interviewers'
        }
        subtitle={
          withRecording
            ? 'Pick who interviews each applicant and who reviews the recording after. Auto-assign spreads the load and never has anyone review their own interview.'
            : 'Pick who interviews each applicant. Auto-assign spreads interviews evenly and avoids conflicts of interest when the team allows.'
        }
        actions={
          scope.cycleId && (
            <span className="flex items-center gap-2">
              <PanelsButton cycleId={scope.cycleId} />
              <ConflictsButton cycleId={scope.cycleId} />
            </span>
          )
        }
      />
      {!scope.cycleId || roleIds.length === 0 ? (
        scope.isLoading || scope.roles.isLoading ? (
          <LoadingText />
        ) : (
          <EmptyState title="Add an opening first" />
        )
      ) : !roleId ? (
        <InterviewersOverview
          cycleId={scope.cycleId}
          roleIds={roleIds}
          roleLabel={scope.roles.roleLabel}
        />
      ) : known ? (
        <Board
          cycleId={scope.cycleId}
          roleLabel={scope.roles.roleLabel}
          roleId={roleId}
        />
      ) : (
        <EmptyState title="This position isn't in this cycle" />
      )}
    </div>
  )
}

function InterviewersOverview({
  cycleId,
  roleIds,
  roleLabel,
}: {
  cycleId: string
  roleIds: string[]
  roleLabel: (id: string) => string
}) {
  const toCycle = useCycleHref()
  const router = useRouter()
  const { data: board = [] } = useInterviewBoard(cycleId, { history: true })
  const { ivEach, withRecording, recEach } = useInterviewSetup(cycleId)
  const { data: workflow } = useWorkflow(cycleId)
  const only = roleIds.length === 1 ? roleIds[0] : null
  useEffect(() => {
    if (only) router.replace(toCycle(`/cycle/assign-interviewers/${only}`))
  }, [only, router, toCycle])
  if (only) return <LoadingText />

  const assigned = (r: InterviewEntry) =>
    r.interviewers.length + (withRecording ? r.reviewers.length : 0)
  const short = (r: InterviewEntry) =>
    !r.done &&
    (r.interviewers.length < ivEach ||
      (withRecording && r.reviewers.length < recEach))

  return (
    <PositionList
      columns={[
        { label: 'Applicants' },
        { label: withRecording ? 'Interviewers & reviewers' : 'Interviewers' },
        {
          label: withRecording ? 'Due dates' : 'Due date',
          width: withRecording ? 'minmax(22rem,2.2fr)' : 'minmax(14rem,1.4fr)',
        },
        { label: 'Release to interviewers', width: 'minmax(10rem,1.2fr)' },
      ]}
      rows={roleIds.map((id) => {
        const rows = board.filter(
          (r) => r.roleId === id && IN_INTERVIEWS.has(r.stage)
        )
        return {
          id,
          name: roleLabel(id),
          href: toCycle(`/cycle/assign-interviewers/${id}`),
          cells: [
            rows.length,
            <AssignmentBadge
              key="assigned"
              unassigned={
                rows.length > 0 && rows.every((r) => assigned(r) === 0)
              }
              short={rows.filter(short).length}
            />,
            <StopRowClick key="due">
              <div className="flex flex-col gap-1">
                <InterviewDue
                  cycleId={cycleId}
                  roleId={id}
                  field="interview_closes_at"
                  label={withRecording ? 'Interviews' : undefined}
                />
                {withRecording && (
                  <InterviewDue
                    cycleId={cycleId}
                    roleId={id}
                    field="interview_review_closes_at"
                    label="Reviews"
                  />
                )}
              </div>
            </StopRowClick>,
            <StopRowClick key="release">
              <ReleaseInterviews
                cycleId={cycleId}
                roleId={id}
                name={roleLabel(id)}
                released={isReleased(workflow, 'interviews', id)}
                blocked={releaseBlocked(workflow, 'interviews', id)}
                withRecording={withRecording}
              />
            </StopRowClick>,
          ],
        }
      })}
    />
  )
}

function Board({
  cycleId,
  roleLabel,
  roleId,
}: {
  cycleId: string
  roleLabel: (id: string) => string
  roleId: string
}) {
  const { data: board = [], isLoading } = useInterviewBoard(cycleId, {
    history: true,
  })
  const { data: staffing, isLoading: staffingLoading } = useStaffing(cycleId)
  const { data: conflicts = [] } = useReviewConflicts(cycleId)
  const { data: routing } = useRouting(cycleId)
  const { data: scripts = [] } = useInterviewScripts(cycleId, roleId)
  const setScript = useSetInterviewScript(cycleId)
  const [discipline, setDiscipline] = useState('')
  const [useRoutes, setUseRoutes] = useState(true)
  const { data: staff = [] } = useCycleStaff(cycleId)
  const { isAdmin } = useStaffAccess()
  const {
    isLoading: setupLoading,
    ivEach,
    withRecording,
    recEach,
  } = useInterviewSetup(cycleId)
  const m = useInterviewBoardMutations(cycleId)
  const toast = useToast()
  const [plan, setPlan] = useState<InterviewPlan | null>(null)
  const [onlyShort, setOnlyShort] = useState(false)
  const [clearing, setClearing] = useState(false)
  const { data: panels = [] } = useInterviewPanels(cycleId)
  const usable = panels.filter((g) => (g.members ?? []).length > 0)
  const panelMode = usable.length > 0
  const { data: workflow, isLoading: workflowLoading } = useWorkflow(cycleId)
  const released = isReleased(workflow, 'interviews', roleId)
  const editable = !plan && !released
  const canAdd = !plan
  const { data: days = new Map<string, string>() } = useStaffSlots(cycleId)
  const { cycle } = useCycleScope()
  const matching = !!cycle?.match_by_slot
  const missedDay = new Set(plan?.no_slot_match ?? [])
  const noSharedDay = (r: InterviewEntry) => {
    if (missedDay.has(r.applicationId)) return true
    const assigned = r.interviewers.map((x) => days.get(x.nuid) ?? '')
    return (
      r.available.length > 0 &&
      assigned.length > 0 &&
      assigned.every((d) => d) &&
      !assigned.some((d) => r.available.includes(d))
    )
  }
  const teams = usable.map((g) => ({
    id: g.id,
    name: panelName(g),
    members: (g.members ?? []).map((x) => x.user_nuid),
  }))

  const proposed = (kind: Kind) => {
    const map = new Map<string, string[]>()
    for (const p of (kind === 'interviewers'
      ? plan?.interviewers
      : plan?.recording_reviewers) ?? [])
      map.set(interviewKey(p.application_id, p.route_option), [
        ...(map.get(interviewKey(p.application_id, p.route_option)) ?? []),
        p.nuid,
      ])
    return map
  }
  const newIv = proposed('interviewers')
  const newRec = proposed('reviewers')
  const names = new Map<string, string>()
  for (const p of staff) names.set(p.user_nuid, p.full_name)
  for (const r of board)
    for (const x of [...r.interviewers, ...r.reviewers])
      names.set(x.nuid, x.name)
  for (const p of [
    ...(plan?.interviewers ?? []),
    ...(plan?.recording_reviewers ?? []),
  ])
    names.set(p.nuid, p.full_name)
  const nameOf = (nuid: string) => names.get(nuid) ?? nuid

  // Moved on or turned down: kept for the record, no longer assignable.
  const current = (r: InterviewEntry) => IN_INTERVIEWS.has(r.stage)
  const ivNeed = (r: InterviewEntry) =>
    !current(r)
      ? 0
      : Math.max(
          0,
          ivEach - r.interviewers.length - (newIv.get(r.key)?.length ?? 0)
        )
  const recNeed = (r: InterviewEntry) =>
    withRecording && current(r)
      ? Math.max(
          0,
          recEach - r.reviewers.length - (newRec.get(r.key)?.length ?? 0)
        )
      : 0
  const short = (r: InterviewEntry) => !r.done && ivNeed(r) + recNeed(r) > 0
  const shortIn = (id: string) =>
    board.filter((r) => r.roleId === id && short(r)).length

  const rows = board.filter((r) => r.roleId === roleId)
  const route = routing?.routes.find((x) => x.roleId === roleId)
  const routedOf = (r: InterviewEntry) => routing?.byApp[r.applicationId]
  // Each discipline's interview draws only from that discipline's groups.
  const interviewRouted = (r: InterviewEntry) => {
    const x = routedOf(r)
    return x && r.option ? { ...x, options: [r.option] } : x
  }
  const firstRow = (r: InterviewEntry) =>
    board.find((b) => b.applicationId === r.applicationId)?.key === r.key
  const setInterviewRoute = useSetInterviewRoute()
  const inRoute = rows.filter((r) =>
    routeMatches(discipline, route, interviewRouted(r))
  )
  const shown = onlyShort ? inRoute.filter(short) : inRoute
  const ivShort = rows.filter((r) => !r.done && ivNeed(r) > 0).length
  const recShort = rows.filter((r) => !r.done && recNeed(r) > 0).length
  const added =
    (plan?.interviewers?.length ?? 0) + (plan?.recording_reviewers?.length ?? 0)
  const stillShort = new Set([
    ...(plan?.short_interviewers ?? []),
    ...(plan?.short_recording ?? []),
  ]).size
  const notes = [
    ...(plan?.warnings ?? []),
    ...(stillShort > 0
      ? [
          `${stillShort} applicant${stillShort === 1 ? '' : 's'} will still be short.`,
        ]
      : []),
  ]
  const removable = rows.some(
    (r) =>
      current(r) && !r.done && r.interviewers.length + r.reviewers.length > 0
  )

  const load = new Map<
    string,
    { iv: number; ivPlus: number; rec: number; recPlus: number }
  >()
  const bump = (nuid: string, key: 'iv' | 'ivPlus' | 'rec' | 'recPlus') => {
    const cur = load.get(nuid) ?? { iv: 0, ivPlus: 0, rec: 0, recPlus: 0 }
    cur[key]++
    load.set(nuid, cur)
  }
  for (const p of staffing?.positions ?? [])
    for (const n of p.interviewers ?? [])
      if (!load.has(n)) load.set(n, { iv: 0, ivPlus: 0, rec: 0, recPlus: 0 })
  for (const r of board) {
    r.interviewers.forEach((x) => bump(x.nuid, 'iv'))
    r.reviewers.forEach((x) => bump(x.nuid, 'rec'))
  }
  for (const p of plan?.interviewers ?? []) bump(p.nuid, 'ivPlus')
  for (const p of plan?.recording_reviewers ?? []) bump(p.nuid, 'recPlus')
  const loads = [...load.entries()]
    .map(([nuid, l]) => ({
      nuid,
      name: nameOf(nuid),
      ...l,
      total: l.iv + l.ivPlus + l.rec + l.recPlus,
    }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))
  const most = Math.max(1, ...loads.map((l) => l.total))

  async function run(p: Promise<unknown>) {
    try {
      await p
    } catch (err) {
      toast(apiErrorDetail(err), { variant: 'error' })
    }
  }

  async function autoAssign(dryRun: boolean) {
    try {
      const result = await m.auto.mutateAsync({
        roleIds: [roleId],
        withRecording,
        byPanel: panelMode,
        matchSlots: matching,
        dryRun,
        ignoreRouting: !!route && !useRoutes,
      })
      const n =
        (result.interviewers?.length ?? 0) +
        (result.recording_reviewers?.length ?? 0)
      if (dryRun) {
        if (n) return setPlan(result)
        return toast(
          "Auto-assign can't fill the rest. Check the team and conflicts, or add by hand."
        )
      }
      toast(`Assigned ${n}`)
      setPlan(null)
    } catch (err) {
      toast(apiErrorDetail(err), { variant: 'error' })
    }
  }

  async function clear() {
    try {
      await m.clear.mutateAsync({ roleId, reviewers: withRecording })
      setClearing(false)
      toast('Cleared')
    } catch (err) {
      toast(apiErrorDetail(err), { variant: 'error' })
    }
  }

  if (isLoading || staffingLoading || setupLoading || workflowLoading)
    return <LoadingText />

  const eligible = (r: InterviewEntry) =>
    routedOf(r)?.interviewers ??
    staffing?.positions.find((p) => p.role_id === r.roleId)?.interviewers ??
    []
  const eligibleRec = (r: InterviewEntry) =>
    routedOf(r)?.recordingReviewers ?? eligible(r)
  // The team comes first; anyone else on staff is a confirmed override.
  const pickable = (r: InterviewEntry, recording = false) => {
    const team = recording ? eligibleRec(r) : eligible(r)
    return [
      ...team,
      ...staff.map((x) => x.user_nuid).filter((n) => !team.includes(n)),
    ]
  }
  const blocked = (r: InterviewEntry) =>
    conflicts
      .filter((c) => c.applicant_nuid === r.applicantNuid)
      .map((c) => c.lead_nuid)

  return (
    <div className="flex flex-col gap-4">
      {plan && (
        <div className="flex flex-col gap-2 border border-emerald-300 bg-emerald-50/60 px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-emerald-900">
              Previewing {plan.interviewers?.length ?? 0} interviewer
              {(plan.interviewers?.length ?? 0) === 1 ? '' : 's'}
              {withRecording &&
                ` and ${plan.recording_reviewers?.length ?? 0} recording reviewer${(plan.recording_reviewers?.length ?? 0) === 1 ? '' : 's'}`}{' '}
              for {roleLabel(roleId)}. Nothing is saved yet.
            </span>
            <span className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setPlan(null)}>
                Discard
              </Button>
              <Button
                size="sm"
                disabled={added === 0 || m.auto.isPending}
                onClick={() => autoAssign(false)}
              >
                Apply
              </Button>
            </span>
          </div>
          {notes.map((n) => (
            <p key={n} className="text-xs text-amber-700">
              {n}
            </p>
          ))}
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_17rem]">
        <Card padding="none">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-5 py-2">
            <div className="text-text-muted flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <span>
                {rows.length}{' '}
                {rows.some((r) => r.option) ? 'interview' : 'applicant'}
                {rows.length === 1 ? '' : 's'}
              </span>
              {editable && panelMode && (
                <Tooltip label="Each applicant gets one whole interview panel. Delete the panels to assign people one by one.">
                  <span className="text-text-subtle inline-flex items-center gap-2 text-xs">
                    by interview panel
                    <Count value={usable.length} />
                  </span>
                </Tooltip>
              )}
              {shortIn(roleId) > 0 && shortIn(roleId) < rows.length && (
                <label className="flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={onlyShort}
                    onChange={(e) => setOnlyShort(e.target.checked)}
                    className="accent-ink h-3.5 w-3.5"
                  />
                  Only short
                </label>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {editable && removable && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setClearing(true)}
                >
                  Clear
                </Button>
              )}
              {canAdd && !plan && route && (
                <RouteToggle checked={useRoutes} onChange={setUseRoutes} />
              )}
              {canAdd &&
                (shortIn(roleId) === 0 ? (
                  <Tooltip label="Everyone has enough people">
                    <Button size="sm" disabled>
                      <Sparkles /> Preview auto-assign
                    </Button>
                  </Tooltip>
                ) : (
                  <Button
                    size="sm"
                    disabled={m.auto.isPending}
                    onClick={() => autoAssign(true)}
                  >
                    <Sparkles /> Preview auto-assign
                  </Button>
                ))}
              <ReleaseInterviews
                cycleId={cycleId}
                roleId={roleId}
                name={roleLabel(roleId)}
                released={released}
                blocked={releaseBlocked(workflow, 'interviews', roleId)}
                withRecording={withRecording}
              />
            </div>
          </div>

          {route && (
            <div className="border-b border-gray-100 px-5 py-2">
              <RouteFilter
                route={route}
                rows={rows.map((r) => ({
                  routed: interviewRouted(r),
                  short: short(r),
                }))}
                value={discipline}
                onChange={setDiscipline}
              />
            </div>
          )}
          {rows.length > 0 && (
            <div
              className={cn(
                'text-text-subtle grid items-baseline gap-4 border-b border-gray-100 px-5 py-1.5 text-xs',
                withRecording
                  ? 'grid-cols-[12rem_1fr_1fr]'
                  : 'grid-cols-[12rem_1fr_auto]'
              )}
            >
              <span>Applicant</span>
              <ColumnHead
                label="Interviewers"
                missing={ivShort}
                due={
                  <DueLink
                    cycleId={cycleId}
                    roleId={roleId}
                    field="interview_closes_at"
                  />
                }
              />
              {withRecording ? (
                <ColumnHead
                  label="Recording reviewers"
                  missing={recShort}
                  due={
                    <DueLink
                      cycleId={cycleId}
                      roleId={roleId}
                      field="interview_review_closes_at"
                    />
                  }
                />
              ) : (
                <span />
              )}
            </div>
          )}

          {shown.length === 0 ? (
            <p className="text-text-subtle px-5 py-6 text-center text-sm">
              {rows.length === 0
                ? 'No one is in interviews for this opening yet. Advance applicants on Shortlist.'
                : inRoute.length === 0
                  ? 'No one here picked this.'
                  : 'Everyone has enough people.'}
            </p>
          ) : (
            <div className="max-h-[60vh] overflow-y-auto">
              {shown.map((r) => {
                const off = new Set(blocked(r))
                return (
                  <div
                    key={r.key}
                    className={cn(
                      'grid items-center gap-4 border-b border-gray-100 px-5 py-1.5 last:border-b-0',
                      withRecording
                        ? 'grid-cols-[12rem_1fr_1fr]'
                        : 'grid-cols-[12rem_1fr_auto]'
                    )}
                  >
                    <div className="flex min-w-0 flex-col gap-1">
                      <span
                        className={cn(
                          'flex min-w-0 items-center gap-1.5 text-sm font-medium',
                          r.done ? 'text-text-muted' : 'text-ink'
                        )}
                        title={interviewStatus(r)}
                      >
                        {r.done && (
                          <Check
                            size={13}
                            strokeWidth={3}
                            className="shrink-0 text-emerald-600"
                          />
                        )}
                        <span className="truncate">{r.name}</span>
                        {r.returner && (
                          <ReturnerBadge
                            kind={r.returnerKind}
                            sameRole={r.roleReturner}
                          />
                        )}
                        {matching && !r.done && noSharedDay(r) && (
                          <span className="shrink-0 text-[10px] font-normal text-amber-600">
                            No shared day
                          </span>
                        )}
                      </span>
                      {(r.option ||
                        scripts.length > 1 ||
                        (route && routedOf(r) && firstRow(r))) && (
                        <span className="flex flex-wrap items-center gap-1.5">
                          {r.option && (
                            <span className="bg-ink/5 text-ink shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium">
                              {r.option}
                            </span>
                          )}
                          {route && routedOf(r) && firstRow(r) && (
                            <DisciplinePicker
                              options={routedOf(r)!.options}
                              value={routedOf(r)!.interviewOptions}
                              disabled={!canAdd}
                              onChange={(options) =>
                                run(
                                  setInterviewRoute.mutateAsync({
                                    applicationId: r.applicationId,
                                    options,
                                  })
                                )
                              }
                            />
                          )}
                          {scripts.length > 1 && (
                            <ScriptPicker
                              scripts={scripts}
                              value={r.scriptId}
                              disabled={r.done}
                              onChange={(scriptId) =>
                                run(
                                  setScript.mutateAsync({
                                    applicationId: r.applicationId,
                                    option: r.option,
                                    scriptId,
                                  })
                                )
                              }
                            />
                          )}
                        </span>
                      )}
                    </div>
                    <Chips
                      people={r.interviewers}
                      proposed={newIv.get(r.key) ?? []}
                      need={ivNeed(r)}
                      locked={r.done || !current(r)}
                      canAdd={canAdd && current(r) && !r.done}
                      overfill={isAdmin}
                      nameOf={nameOf}
                      flagged={off}
                      options={pickable(r).filter(
                        (n) =>
                          !r.interviewers.some((x) => x.nuid === n) &&
                          !r.reviewers.some((x) => x.nuid === n)
                      )}
                      teams={teams}
                      panelOptions={usable
                        .filter((g) =>
                          (g.members ?? []).every(
                            (x) =>
                              !off.has(x.user_nuid) &&
                              eligible(r).includes(x.user_nuid) &&
                              !r.interviewers.some(
                                (i) => i.nuid === x.user_nuid
                              )
                          )
                        )
                        .map((g) => ({
                          value: `panel:${g.id}`,
                          label: panelName(g),
                          badge: {
                            label: 'Panel',
                            className: 'text-text-muted bg-gray-100',
                          },
                        }))}
                      label={`Add an interviewer for ${r.name}`}
                      onAdd={(value) =>
                        run(
                          (async () => {
                            const panel = value.startsWith('panel:')
                              ? usable.find((g) => `panel:${g.id}` === value)
                              : null
                            const nuids = panel
                              ? (panel.members ?? []).map((x) => x.user_nuid)
                              : [value]
                            for (const nuid of nuids)
                              await m.add.mutateAsync({
                                kind: 'interviewers',
                                applicationId: r.applicationId,
                                option: r.option,
                                nuid,
                              })
                          })()
                        )
                      }
                      onRemove={(ids) =>
                        run(
                          (async () => {
                            for (const id of ids)
                              await m.remove.mutateAsync({
                                kind: 'interviewers',
                                assignmentId: id,
                              })
                          })()
                        )
                      }
                    />
                    {withRecording ? (
                      <Chips
                        people={r.reviewers}
                        proposed={newRec.get(r.key) ?? []}
                        need={recNeed(r)}
                        locked={!current(r)}
                        canAdd={canAdd && current(r)}
                        overfill={isAdmin}
                        nameOf={nameOf}
                        flagged={off}
                        options={pickable(r, true).filter(
                          (n) =>
                            !r.interviewers.some((x) => x.nuid === n) &&
                            !r.reviewers.some((x) => x.nuid === n)
                        )}
                        label={`Add a recording reviewer for ${r.name}`}
                        onAdd={(nuid) =>
                          run(
                            m.add.mutateAsync({
                              kind: 'reviewers',
                              applicationId: r.applicationId,
                              option: r.option,
                              nuid,
                            })
                          )
                        }
                        onRemove={(ids) =>
                          run(
                            (async () => {
                              for (const id of ids)
                                await m.remove.mutateAsync({
                                  kind: 'reviewers',
                                  assignmentId: id,
                                })
                            })()
                          )
                        }
                      />
                    ) : (
                      <span className="w-16 text-right text-xs">
                        {ivNeed(r) > 0 && !r.done ? (
                          <span className="text-amber-600">
                            Needs {ivNeed(r)}
                          </span>
                        ) : (
                          <Check
                            size={13}
                            strokeWidth={3}
                            className="ml-auto text-emerald-600"
                          />
                        )}
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </Card>

        <Card padding="none">
          <div className="flex items-baseline justify-between border-b border-gray-100 px-4 py-3">
            <span className="font-display text-text-subtle text-[11px] tracking-wider uppercase">
              Workload
            </span>
            <span className="text-text-subtle text-xs">all openings</span>
          </div>
          {loads.length === 0 ? (
            <p className="text-text-subtle px-4 py-6 text-center text-sm">
              Pick who interviews on Recruitment team.
            </p>
          ) : (
            <ul className="flex max-h-[60vh] flex-col gap-2.5 overflow-y-auto px-4 py-3">
              {loads.map((l) => (
                <li key={l.nuid} className="flex flex-col gap-1 text-sm">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="text-ink truncate">{l.name}</span>
                    <span className="text-text-muted inline-flex shrink-0 items-baseline gap-3 text-xs tabular-nums">
                      <span>
                        <span className="text-ink">{l.iv}</span>
                        {l.ivPlus > 0 && (
                          <span className="text-emerald-700"> +{l.ivPlus}</span>
                        )}
                        {withRecording && ' interviews'}
                      </span>
                      {withRecording && (
                        <span>
                          <span className="text-ink">{l.rec}</span>
                          {l.recPlus > 0 && (
                            <span className="text-emerald-700">
                              {' '}
                              +{l.recPlus}
                            </span>
                          )}{' '}
                          recordings
                        </span>
                      )}
                    </span>
                  </span>
                  <span className="flex h-1.5 w-full bg-gray-100">
                    <span
                      className="bg-ink block h-full"
                      style={{ width: `${((l.iv + l.rec) / most) * 100}%` }}
                    />
                    <span
                      className="block h-full bg-emerald-400"
                      style={{
                        width: `${((l.ivPlus + l.recPlus) / most) * 100}%`,
                      }}
                    />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <ConfirmDialog
        open={clearing}
        onOpenChange={setClearing}
        title={`Clear ${roleLabel(roleId)}?`}
        description={
          withRecording
            ? 'Interviewers and recording reviewers come off everyone whose interview isn’t done yet.'
            : 'Interviewers come off everyone whose interview isn’t done yet.'
        }
        confirmLabel="Clear"
        pending={m.clear.isPending}
        onConfirm={clear}
      />
    </div>
  )
}

export function interviewStatus(r: InterviewEntry) {
  if (r.done) return 'Interview done'
  if (r.started) return 'In progress'
  if (r.scheduledAt)
    return `Scheduled ${formatDeadline(new Date(r.scheduledAt))}`
  if (r.requestedAt) return 'Request sent'
  return 'Not scheduled'
}

type Team = { id: string; name: string; members: string[] }

function panelName(g: {
  name: string
  members?: { full_name?: string | null }[] | null
}) {
  const names = (g.members ?? []).map((x) => x.full_name).filter(Boolean)
  return names.length ? names.join(' & ') : g.name
}

function grouped<T>(items: T[], nuidOf: (x: T) => string, teams: Team[]) {
  const left = [...items]
  const groups: { team: Team; items: T[] }[] = []
  for (const team of teams) {
    const hit = team.members.map((m) => left.find((x) => nuidOf(x) === m))
    if (team.members.length > 1 && hit.every(Boolean)) {
      groups.push({ team, items: hit as T[] })
      for (const h of hit) left.splice(left.indexOf(h as T), 1)
    }
  }
  return { groups, rest: left }
}

function Chips({
  people,
  proposed,
  need,
  locked,
  canAdd,
  overfill = false,
  nameOf,
  options,
  flagged,
  panelOptions = [],
  teams = [],
  label,
  onAdd,
  onRemove,
}: {
  panelOptions?: SearchableSelectOption[]
  teams?: Team[]
  people: Person[]
  proposed: string[]
  need: number
  locked: boolean
  canAdd: boolean
  overfill?: boolean
  nameOf: (nuid: string) => string
  options: string[]
  flagged?: Set<string>
  label: string
  onAdd: (nuid: string) => void
  onRemove: (assignmentIds: string[]) => void
}) {
  const current = grouped(people, (x) => x.nuid, teams)
  const planned = grouped(proposed, (n) => n, teams)
  const chip = 'flex items-center gap-1 border px-2 py-0.5 text-xs'
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1.5">
      {current.groups.map(({ team, items }) => {
        const done = items.every((x) => x.done)
        return (
          <span
            key={team.id}
            className={cn(chip, 'text-ink border-gray-300 bg-gray-50')}
          >
            <Users size={11} className="text-text-subtle" />
            {done && (
              <Check size={11} strokeWidth={3} className="text-emerald-600" />
            )}
            <Tooltip label={items.map((x) => x.name).join(', ')}>
              <span className="block max-w-40 truncate">{team.name}</span>
            </Tooltip>
            {!done && !locked && (
              <button
                type="button"
                aria-label={`Remove ${team.name}`}
                onClick={() => onRemove(items.map((x) => x.assignmentId))}
                className="text-text-faint hover:text-ink -mr-0.5"
              >
                <X size={11} />
              </button>
            )}
          </span>
        )
      })}
      {current.rest.map((x) => (
        <span
          key={x.assignmentId}
          className={cn(chip, 'text-ink border-gray-200 bg-white')}
        >
          {x.done && (
            <Check size={11} strokeWidth={3} className="text-emerald-600" />
          )}
          <TruncatedName name={x.name} />
          {!x.done && !locked && (
            <button
              type="button"
              aria-label={`Remove ${x.name}`}
              onClick={() => onRemove([x.assignmentId])}
              className="text-text-faint hover:text-ink -mr-0.5"
            >
              <X size={11} />
            </button>
          )}
        </span>
      ))}
      {planned.groups.map(({ team }) => (
        <span
          key={team.id}
          className={cn(
            chip,
            'border-dashed border-emerald-400 bg-emerald-50 text-emerald-800'
          )}
        >
          <Users size={11} /> + {team.name}
        </span>
      ))}
      {planned.rest.map((n) => (
        <span
          key={n}
          className={cn(
            chip,
            'border-dashed border-emerald-400 bg-emerald-50 text-emerald-800'
          )}
        >
          + <TruncatedName name={nameOf(n)} />
        </span>
      ))}
      {canAdd && (need > 0 || overfill) && (
        <SearchableSelect
          key={people.length}
          variant="link"
          options={[
            ...panelOptions,
            ...options.map((n) => ({
              value: n,
              label: nameOf(n),
              badge: flagged?.has(n)
                ? {
                    label: 'Conflict',
                    className: 'text-amber-700 bg-amber-50',
                  }
                : undefined,
            })),
          ]}
          onValueChange={onAdd}
          placeholder="+ Add"
          searchPlaceholder="Search people"
          emptyText="No one else can take this"
          className="text-text-subtle hover:text-ink px-1 py-0.5 text-xs"
          ariaLabel={label}
        />
      )}
    </span>
  )
}

function useInterviewDue(
  cycleId: string,
  roleId: string,
  field: 'interview_closes_at' | 'interview_review_closes_at'
) {
  const { data: workflow } = useWorkflow(cycleId)
  const { setDeadline: update } = useWorkflowMutations(cycleId)
  const toast = useToast()
  const kind =
    field === 'interview_closes_at' ? 'interviewer' : 'recording_reviewer'
  const at = (k: 'interviewer' | 'recording_reviewer') => {
    const raw = dueAt(workflow, 'interviews', roleId, k)
    return raw ? new Date(raw) : null
  }
  const due = at(kind) ?? undefined
  const interviews = at('interviewer')
  const recordings = at('recording_reviewer')
  function save(date: Date) {
    const tooEarly =
      field === 'interview_review_closes_at'
        ? !!interviews && date <= interviews
        : !!recordings && date >= recordings
    if (tooEarly)
      return toast('Recording reviews have to be due after interviews.', {
        variant: 'error',
      })
    update
      .mutateAsync({
        roleId,
        step: 'interviews',
        kind,
        dueAt: date.toISOString(),
      })
      .catch((err) => toast(apiErrorDetail(err), { variant: 'error' }))
  }
  return { due, save, pending: update.isPending }
}

function InterviewDue({
  cycleId,
  roleId,
  field,
  label,
}: {
  cycleId: string
  roleId: string
  field: 'interview_closes_at' | 'interview_review_closes_at'
  label?: string
}) {
  const { due, save, pending } = useInterviewDue(cycleId, roleId, field)
  const picker = (
    <DeadlinePicker
      value={due?.toISOString()}
      disabled={pending}
      onValueChange={save}
    />
  )
  if (!label) return picker
  return (
    <span className="flex items-center gap-2">
      <span className="text-text-muted w-16 shrink-0 text-xs">{label}</span>
      {picker}
    </span>
  )
}

export function EditableDue({
  cycleId,
  roleId,
  field,
  label,
  icon,
  short = false,
}: {
  cycleId: string
  roleId: string
  field: 'interview_closes_at' | 'interview_review_closes_at'
  label: string
  icon?: LucideIcon
  short?: boolean
}) {
  const { due, save, pending } = useInterviewDue(cycleId, roleId, field)
  if (short)
    return <ShortDue due={due} onSave={save} disabled={pending} label={label} />
  return (
    <DateTimePicker
      value={due}
      disabled={pending}
      onValueChange={save}
      trigger={
        <button
          type="button"
          className="group -mx-1.5 flex items-center gap-2 px-1.5 py-0.5 text-left hover:bg-gray-50"
        >
          {due ? (
            <DueLine date={due} label={label} icon={icon} />
          ) : (
            <span className="text-text-subtle text-sm">
              Set {label.toLowerCase()} date
            </span>
          )}
          <Pencil
            size={13}
            className="text-text-subtle group-hover:text-ink shrink-0"
          />
        </button>
      }
    />
  )
}

function DueLink({
  cycleId,
  roleId,
  field,
}: {
  cycleId: string
  roleId: string
  field: 'interview_closes_at' | 'interview_review_closes_at'
}) {
  const { due, save, pending } = useInterviewDue(cycleId, roleId, field)
  return (
    <DateTimePicker
      value={due}
      disabled={pending}
      onValueChange={save}
      trigger={
        <button
          type="button"
          className={cn(
            'text-xs underline decoration-dotted underline-offset-4',
            due
              ? 'text-ink hover:text-text-muted'
              : 'text-text-subtle hover:text-ink'
          )}
        >
          {due ? `Due ${formatDeadline(due)}` : 'Set due date'}
        </button>
      }
    />
  )
}

function PanelsButton({ cycleId }: { cycleId: string }) {
  const { data: panels = [] } = useInterviewPanels(cycleId)
  const { data: staffing } = useStaffing(cycleId)
  const { ivEach } = useInterviewSetup(cycleId)
  const { create, remove } = useInterviewPanelMutations(cycleId)
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<string[]>([])

  const team = [
    ...new Set(
      (staffing?.positions ?? []).flatMap((p) => p.interviewers ?? [])
    ),
  ]
  const { data: staff = [] } = useCycleStaff(cycleId)
  const nameOf = (nuid: string) =>
    staff.find((p) => p.user_nuid === nuid)?.full_name ?? nuid
  const inPanel = new Set(
    panels.flatMap((g) => (g.members ?? []).map((x) => x.user_nuid))
  )

  const free = team
    .filter((n) => !inPanel.has(n))
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
  const size = Math.max(2, ivEach)

  async function autoCreate() {
    const chunks: string[][] = []
    for (let i = 0; i < free.length; i += size)
      chunks.push(free.slice(i, i + size))
    const tail = chunks[chunks.length - 1]
    if (chunks.length > 1 && tail.length < 2) {
      chunks.pop()
      chunks[chunks.length - 1].push(...tail)
    }
    try {
      await create.mutateAsync(
        chunks.map((members) => ({
          name: members.map(nameOf).join(' & '),
          member_nuids: members,
        }))
      )
    } catch (err) {
      toast(apiErrorDetail(err), { variant: 'error' })
    }
  }

  async function add() {
    const name = picked.map(nameOf).join(' & ')
    try {
      await create.mutateAsync([{ name, member_nuids: picked }])
      setPicked([])
    } catch (err) {
      toast(apiErrorDetail(err), { variant: 'error' })
    }
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Users /> Interview panels
        {panels.length > 0 && (
          <span className="text-text-muted tabular-nums">{panels.length}</span>
        )}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Interview panels</DialogTitle>
            <DialogDescription>
              People who interview together. With panels, auto-assign gives each
              applicant one whole panel. Panels of {ivEach} match your
              interviewers each.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            {panels.map((g) => (
              <div
                key={g.id}
                className="flex items-center justify-between gap-3 border border-gray-200 px-3 py-2 text-sm"
              >
                <span className="text-ink font-medium">{panelName(g)}</span>
                <span className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={`Delete ${panelName(g)}`}
                    onClick={() =>
                      remove
                        .mutateAsync(g.id)
                        .catch((err) =>
                          toast(apiErrorDetail(err), { variant: 'error' })
                        )
                    }
                    className="text-text-faint hover:text-ink"
                  >
                    <X size={14} />
                  </button>
                </span>
              </div>
            ))}
          </div>
          {free.length >= 2 && (
            <Button
              variant="outline"
              size="sm"
              className="w-fit"
              disabled={create.isPending}
              onClick={autoCreate}
            >
              <Sparkles /> Auto-create panels of {size} from {free.length}{' '}
              people
            </Button>
          )}
          <div className="flex flex-col gap-2 border-t border-gray-100 pt-3">
            <span className="text-text-muted text-xs">
              Or pick people for a panel
            </span>
            <div className="flex flex-wrap gap-1.5">
              {team
                .filter((n) => !inPanel.has(n))
                .map((n) => {
                  const on = picked.includes(n)
                  return (
                    <button
                      key={n}
                      type="button"
                      onClick={() =>
                        setPicked(
                          on ? picked.filter((x) => x !== n) : [...picked, n]
                        )
                      }
                      className={cn(
                        'border px-2.5 py-1 text-xs transition-colors',
                        on
                          ? 'border-ink bg-ink text-white'
                          : 'text-ink border-gray-200 hover:border-gray-400'
                      )}
                    >
                      {nameOf(n)}
                    </button>
                  )
                })}
            </div>
            <Button
              size="sm"
              className="w-fit"
              disabled={picked.length < 2 || create.isPending}
              onClick={add}
            >
              <Plus /> Add panel
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

function ReleaseInterviews({
  cycleId,
  roleId,
  name,
  released,
  blocked,
  withRecording,
}: {
  cycleId: string
  roleId: string
  name: string
  released: boolean
  blocked: string | null
  withRecording: boolean
}) {
  const { release: update } = useWorkflowMutations(cycleId)
  const toast = useToast()
  const [confirm, setConfirm] = useState(false)

  if (released)
    return (
      <span className="flex items-center gap-2 text-sm">
        <span className="size-2 rounded-full bg-emerald-500" />
        <span className="text-ink">Interviews released</span>
      </span>
    )

  async function release() {
    try {
      await update.mutateAsync({ roleId, step: 'interviews', released: true })
      setConfirm(false)
      toast(`Interviews released for ${name}`)
    } catch (err) {
      toast(apiErrorDetail(err), { variant: 'error' })
    }
  }

  return (
    <>
      {blocked ? (
        <Tooltip label={blocked}>
          <Button size="sm" disabled>
            Release interviews
          </Button>
        </Tooltip>
      ) : (
        <Button size="sm" onClick={() => setConfirm(true)}>
          Release interviews
        </Button>
      )}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Release interviews for ${name}?`}
        description={
          withRecording
            ? 'Interviewers and recording reviewers can start. After this you can still add people for applicants who arrive later, and removing someone asks you to confirm.'
            : 'Interviewers can start. After this you can still add interviewers for applicants who arrive later, and removing someone asks you to confirm.'
        }
        confirmLabel="Release"
        pending={update.isPending}
        onConfirm={release}
      />
    </>
  )
}

function ColumnHead({
  label,
  missing,
  due,
}: {
  label: string
  missing: number
  due: React.ReactNode
}) {
  return (
    <span className="flex flex-wrap items-baseline gap-x-2">
      {label}
      {missing > 0 && <span className="text-amber-600">{missing} missing</span>}
      {due}
    </span>
  )
}

// The disciplines an applicant interviews for, one interview each; applied when the menu closes.
function DisciplinePicker({
  options,
  value,
  disabled,
  onChange,
}: {
  options: string[]
  value: string[]
  disabled: boolean
  onChange: (options: string[]) => void
}) {
  const [draft, setDraft] = useState<string[] | null>(null)
  if (options.length === 1 && value.length === 0)
    return (
      <span className="text-text-subtle truncate text-xs font-normal">
        {options[0]}
      </span>
    )
  const picked = draft ?? value
  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) return setDraft(value)
        if (draft && draft.join() !== value.join()) onChange(draft)
        setDraft(null)
      }}
    >
      <DropdownMenuTrigger
        disabled={disabled}
        className="text-text-muted hover:text-ink h-6 max-w-36 shrink-0 truncate rounded border border-gray-200 px-1.5 text-xs font-normal"
        title="Which disciplines they interview for"
      >
        {value.length ? 'Disciplines' : `Any of ${options.join(', ')}`}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel className="text-xs font-normal">
          A separate interview for each
        </DropdownMenuLabel>
        {options.map((o) => (
          <DropdownMenuCheckboxItem
            key={o}
            checked={picked.includes(o)}
            onSelect={(e) => e.preventDefault()}
            onCheckedChange={(on) =>
              setDraft(
                on
                  ? options.filter((x) => x === o || picked.includes(x))
                  : picked.filter((x) => x !== o)
              )
            }
          >
            {o}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const MAIN_SCRIPT = '\u0000main'

function ScriptPicker({
  scripts,
  value,
  disabled,
  onChange,
}: {
  scripts: ScriptSummary[]
  value?: string
  disabled: boolean
  onChange: (scriptId: string | null) => void
}) {
  const main = scripts.find((s) => !s.name)
  return (
    <Select
      value={value && value !== main?.id ? value : MAIN_SCRIPT}
      onValueChange={(v) => onChange(v === MAIN_SCRIPT ? null : v)}
      disabled={disabled}
    >
      <SelectTrigger
        className="h-6 w-auto max-w-32 shrink-0 gap-1 px-1.5 text-xs font-normal"
        aria-label="Interview script"
        title="Which script this interview uses"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={MAIN_SCRIPT}>Main script</SelectItem>
        {scripts
          .filter((s) => s.name)
          .map((s) => (
            <SelectItem key={s.id} value={s.id}>
              {s.name}
            </SelectItem>
          ))}
      </SelectContent>
    </Select>
  )
}
