'use client'

import { useMemo } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { Breadcrumbs } from '@/components/ui/breadcrumbs'
import { EmptyState } from '@/components/ui/empty-state'
import { LoadingText } from '@/components/ui/loading-text'
import { PageHeader } from '@/components/ui/page-header'
import { PAGE_SHELL } from '@/components/ui/page-shell'
import { myWorkCrumbs } from '@/app/(portal)/(staff)/my-work/crumbs'
import { APIError } from '@/lib/api/client'
import { useApplications } from '@/lib/queries/applications'
import { useInterviewsByApplicationIds } from '@/lib/queries/interviews'
import {
  usePreferenceList,
  usePreferenceListDeadlines,
  usePreferenceListFrozenBy,
  usePreferenceListDetails,
  usePreferenceLists,
} from '@/lib/queries/preference-lists'
import { useCycleRoles } from '@/lib/queries/roles'
import { useCurrentUser, useReviewerNames } from '@/lib/queries/users'
import { MEETING_DAY_LABEL } from '@/app/(portal)/(staff)/cycles/[cycleId]/applicants/components/meetingAvailability'
import { formatDate } from '@/lib/utils'
import { LeadTeamTab } from './LeadTeamTab'
import { SubmitListButton } from './SubmitListButton'
import { deadlinePassed } from './deadline'
import { PositionList } from '@/app/(portal)/(staff)/cycles/[cycleId]/components/PositionList'
import { Fact, Facts } from '@/components/ui/facts'
import { Badge } from '@/components/ui/badge'
import { CalendarDays, Clock, Users } from 'lucide-react'
import { formatDeadline } from '@/lib/deadline'

import { useDraftBoard } from '@/lib/queries/drafts'
import { CANDIDATE_STAGES } from '../../components/candidateStages'
export function LeadPreferenceListClient({
  id,
  embedded = false,
}: {
  id: string
  embedded?: boolean
}) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { data: list, isLoading, isError, error } = usePreferenceList(id)
  const cycleId = list?.cycle_id ?? ''
  const { data: currentUser } = useCurrentUser()
  const nameByNuid = useReviewerNames()
  const { roleIds, roleLabel } = useCycleRoles(cycleId)
  const { data: fetchedGroups = [] } = usePreferenceListDetails(cycleId)
  const groups = useMemo(
    () =>
      list
        ? fetchedGroups.map((g) => (g.id === list.id ? list : g))
        : fetchedGroups,
    [fetchedGroups, list]
  )
  const { data: summaries = [] } = usePreferenceLists(cycleId)
  const memberNames = summaries.find((l) => l.id === id)?.member_names ?? []
  const closesAtByRole = usePreferenceListDeadlines(cycleId, roleIds)
  const frozenByRole = usePreferenceListFrozenBy(cycleId, roleIds)

  const roleParam = searchParams.get('role') ?? ''
  const role = roleIds.includes(roleParam)
    ? roleParam
    : roleIds.length === 1
      ? roleIds[0]
      : ''
  const { data: draftBoard } = useDraftBoard(cycleId, role)
  const placementSlots = draftBoard
    ? (draftBoard.placement_rounds ?? 0) * draftBoard.teams.length
    : 0
  const placements =
    draftBoard?.placements_released_at && placementSlots > 0
      ? [...draftBoard.teams]
          .sort((a, b) =>
            a.preference_list_id === id
              ? -1
              : b.preference_list_id === id
                ? 1
                : a.position - b.position
          )
          .map((team) => ({
            team,
            mine: team.preference_list_id === id,
            picks: draftBoard.picks
              .filter(
                (p) =>
                  p.draft_team_id === team.id && p.pick_number <= placementSlots
              )
              .sort((a, b) => a.pick_number - b.pick_number),
          }))
      : []
  const roleHref = (next: string | null) => {
    const params = new URLSearchParams(searchParams.toString())
    params.delete('tab')
    if (next) params.set('role', next)
    else params.delete('role')
    return params.size ? `${pathname}?${params}` : pathname
  }
  const lockReason = (r: string) =>
    frozenByRole[r]
      ? `${frozenByRole[r]} has started`
      : deadlinePassed(closesAtByRole[r])
        ? 'deadline passed'
        : undefined
  const groupLockReason =
    roleIds.length > 0 && roleIds.every((r) => lockReason(r))
      ? lockReason(roleIds[0])
      : undefined
  const { data: everyone = [] } = useApplications(
    { cycle_id: cycleId, stages: CANDIDATE_STAGES },
    undefined,
    { enabled: !!cycleId && !role }
  )

  const { data: pool = [] } = useApplications(
    { cycle_id: cycleId, role_id: role, stages: CANDIDATE_STAGES },
    undefined,
    { enabled: !!cycleId && !!role }
  )

  const applicationIds = useMemo(() => {
    const ids = new Set(pool.map((a) => a.id))
    for (const e of list?.entries ?? []) {
      if (e.role_id === role) ids.add(e.application_id)
    }
    for (const e of list?.personal_entries ?? []) {
      if (e.role_id === role) ids.add(e.application_id)
    }
    return [...ids].sort()
  }, [pool, list, role])
  const { data: interviews = {} } =
    useInterviewsByApplicationIds(applicationIds)
  const ratings = useMemo(
    () =>
      Object.fromEntries(
        applicationIds.map((appId) => [appId, interviews[appId]?.rating])
      ),
    [applicationIds, interviews]
  )

  if (isError) {
    const missing = error instanceof APIError && error.status === 404
    return (
      <div className={PAGE_SHELL}>
        <Breadcrumbs items={myWorkCrumbs(cycleId, 'preference', 'Group')} />
        <EmptyState
          title={missing ? 'Preference list not found' : 'Something went wrong'}
          description={
            missing
              ? "This group doesn't exist, or you don't have access to it."
              : 'This preference list could not be loaded.'
          }
        />
      </div>
    )
  }

  if (isLoading || !list) {
    return (
      <div className={PAGE_SHELL}>
        <LoadingText />
      </div>
    )
  }

  const team = (
    memberNames.length > 0
      ? memberNames
      : list.members.map((m) => nameByNuid.get(m.lead_nuid) ?? 'Member')
  )
    .map((n) => (n === currentUser?.full_name ? 'you' : n.split(' ')[0]))
    .join(', ')
  const deadline = role ? closesAtByRole[role] : undefined
  const subtitle = (
    <Facts>
      <span className="text-ink font-medium">{list.name}</span>
      {team && <Fact icon={Users}>{team}</Fact>}
      {list.meeting_day && (
        <Fact icon={CalendarDays}>
          Meets {MEETING_DAY_LABEL[list.meeting_day]}
        </Fact>
      )}
      {deadline && (
        <Fact icon={Clock}>Due {formatDeadline(new Date(deadline))}</Fact>
      )}
      {list.status === 'submitted' && (
        <Badge size="sm" className="bg-emerald-50 text-emerald-700">
          Submitted {formatDate(list.submitted_at)}
        </Badge>
      )}
    </Facts>
  )

  const unpicked = roleIds.filter(
    (r) => !list.entries.some((e) => e.role_id === r)
  )
  const submit = (
    <SubmitListButton
      list={list}
      roleIds={roleIds}
      lockedReason={groupLockReason}
    />
  )

  if (!role) {
    return (
      <div className={PAGE_SHELL}>
        <PageHeader
          back={
            embedded ? undefined : (
              <Breadcrumbs
                items={myWorkCrumbs(cycleId, 'preference', list.name)}
              />
            )
          }
          title="Preference list"
          subtitle={subtitle}
        />
        {roleIds.length === 0 ? (
          <EmptyState
            title="No roles yet"
            description="This cycle has no applicant roles to rank."
          />
        ) : (
          <div className="flex flex-col gap-4">
            <PositionList
              columns={[
                { label: 'Ranked' },
                { label: 'In Decisions' },
                { label: 'Due' },
                { label: 'Status', width: 'minmax(9rem,1fr)' },
              ]}
              rows={roleIds.map((r) => {
                const ranked = list.entries.filter(
                  (e) => e.role_id === r
                ).length
                const reason = lockReason(r)
                return {
                  id: r,
                  name: roleLabel(r),
                  href: roleHref(r),
                  cells: [
                    ranked,
                    everyone.filter((a) => a.role_id === r).length,
                    closesAtByRole[r]
                      ? formatDeadline(new Date(closesAtByRole[r]))
                      : '—',
                    reason ? (
                      <Badge key="s" className="text-text-muted bg-gray-100">
                        Locked
                      </Badge>
                    ) : ranked > 0 ? (
                      <Badge key="s" className="bg-emerald-50 text-emerald-700">
                        Picked
                      </Badge>
                    ) : (
                      <Badge key="s" className="text-text-muted bg-gray-100">
                        Not started
                      </Badge>
                    ),
                  ],
                }
              })}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-text-muted text-sm">
                {list.status === 'submitted'
                  ? `Submitted ${formatDate(list.submitted_at)}. You can still change it until the deadline.`
                  : unpicked.length > 0
                    ? `${unpicked.map((r) => roleLabel(r)).join(' and ')} ${unpicked.length === 1 ? 'has' : 'have'} no one picked yet.`
                    : 'Every position has picks. Submit the whole list when your team agrees.'}
              </p>
              {submit}
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className={PAGE_SHELL}>
      <PageHeader
        back={
          roleIds.length > 1 ? (
            <Breadcrumbs
              items={[
                { label: 'Preference list', href: roleHref(null) },
                { label: roleLabel(role) },
              ]}
            />
          ) : embedded ? undefined : (
            <Breadcrumbs
              items={myWorkCrumbs(cycleId, 'preference', list.name)}
            />
          )
        }
        title={roleLabel(role)}
        subtitle={subtitle}
        actions={roleIds.length === 1 ? submit : undefined}
      />
      <LeadTeamTab
        key={role}
        list={list}
        role={role}
        roleIds={roleIds}
        pool={pool}
        groups={groups}
        ratings={ratings}
        closesAtByRole={closesAtByRole}
        frozenByRole={frozenByRole}
        currentUserNuid={currentUser?.nuid}
        placements={placements}
      />
    </div>
  )
}
