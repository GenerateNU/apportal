'use client'

import { useIsChief } from '@/lib/queries/cycle-staff'
import { useEffect, useMemo, useState } from 'react'
import { PageContainer } from '@/components/PageContainer'
import { ProgressBar } from '@/components/ProgressBar'
import { TABLE_FRAME } from '@/components/ui/table-styles'
import { LoadingText } from '@/components/ui/loading-text'
import { PageHeader } from '@/components/ui/page-header'
import { SearchInput } from '@/components/ui/search-input'
import { SectionLabel } from '@/components/ui/section-label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useApplications } from '@/lib/queries/applications'
import { useCycleFilter } from '@/hooks/useCycleScope'
import { useChiefs, useCurrentUser, useLeads } from '@/lib/queries/users'
import { useInterviewReviewersBulk } from '@/lib/queries/interview-assignments'
import {
  interviewSubmitted,
  useInterviewsByApplicationIds,
  useUpsertInterview,
} from '@/lib/queries/interviews'
import { useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '@/lib/queries/keys'
import { useToast } from '@/components/ui/toast'
import { apiErrorDetail } from '@/lib/api/client'
import type { ReviewState } from '../../my-reviews/constants'
import { ReviewRow } from '../../my-reviews/components/ReviewRow'
import { REVIEWING_STATE, type ReviewingState } from '../constants'
import { InterviewRow } from './InterviewRow'
import { useCycleRoleFilter } from '@/hooks/useRoleSelection'

// Sentinel for "my own queue" in the viewer-selector below, since Radix
// Select can't use an empty string as a value.
const SELF = 'me'

// Same settle time as the applications table's search.
const SEARCH_DEBOUNCE_MS = 250

export function MyInterviewsClient() {
  const { data: currentUser } = useCurrentUser()
  const { data: leads = [] } = useLeads()
  const { data: chiefs = [] } = useChiefs()

  const isChief = useIsChief()

  const filter = useCycleFilter(isChief ? 'chief' : 'lead')
  const { cycleId, setCycleId } = filter
  // A role ID, or 'all'.
  const { activeRole, setActiveRole, roleIds, roleLabel } =
    useCycleRoleFilter(cycleId)

  // Chief-only: view any interviewer's queue read-only, same list/interview
  // data, just scoped to someone else's nuid instead of the caller's own.
  const [viewingNuid, setViewingNuid] = useState<string>(SELF)
  const viewingOther = isChief && viewingNuid !== SELF
  const interviewers = useMemo(() => {
    const byNuid = new Map<string, { nuid: string; full_name: string }>()
    for (const u of [...leads, ...chiefs]) byNuid.set(u.nuid, u)
    return [...byNuid.values()].sort((a, b) =>
      a.full_name.localeCompare(b.full_name)
    )
  }, [leads, chiefs])
  const viewingName = viewingOther
    ? (interviewers.find((u) => u.nuid === viewingNuid)?.full_name ??
      'this reviewer')
    : undefined

  // Matched server-side, so it narrows the whole queue rather than the rows
  // already in hand.
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  useEffect(() => {
    const timer = setTimeout(
      () => setDebouncedSearch(search),
      SEARCH_DEBOUNCE_MS
    )
    return () => clearTimeout(timer)
  }, [search])

  const interviewerNuid = viewingOther ? viewingNuid : currentUser?.nuid

  const { data: applications = [], isLoading: applicationsLoading } =
    useApplications(
      {
        ...(interviewerNuid && { interviewer_nuid: interviewerNuid }),
        cycle_id: cycleId,
        ...(activeRole !== 'all' && { role_id: activeRole }),
        ...(debouncedSearch && { search: debouncedSearch }),
      },
      undefined,
      { enabled: !!interviewerNuid && !!cycleId }
    )

  // The same person's "assigned to review the recording" queue — a second
  // work stream on the same page, alongside the one above.
  const { data: reviewingApplications = [] } = useApplications(
    {
      ...(interviewerNuid && { recording_reviewer_nuid: interviewerNuid }),
      cycle_id: cycleId,
      ...(activeRole !== 'all' && { role_id: activeRole }),
      ...(debouncedSearch && { search: debouncedSearch }),
    },
    undefined,
    { enabled: !!interviewerNuid && !!cycleId }
  )

  // How far each interview write-up has got, in one request for both lists
  // combined rather than one per row.
  const applicationIds = useMemo(() => {
    const ids = new Set<string>()
    for (const a of applications) ids.add(a.id)
    for (const a of reviewingApplications) ids.add(a.id)
    return [...ids]
  }, [applications, reviewingApplications])
  const { data: interviewByApplicationId } = useInterviewsByApplicationIds(
    applicationIds,
    undefined,
    interviewerNuid
  )

  const rows = useMemo(
    () =>
      applications.map((application) => {
        const interview = interviewByApplicationId?.[application.id]
        const state: ReviewState = interview?.submitted_at
          ? 'submitted'
          : interview?.answers?.length
            ? 'draft'
            : 'none'
        return { application, interview, state }
      }),
    [applications, interviewByApplicationId]
  )

  const interviewedCount = rows.filter((r) => r.state === 'submitted').length

  const upsert = useUpsertInterview()
  const queryClient = useQueryClient()
  const toast = useToast()
  // No option: the server picks the caller's own interview.
  const toggleRequested = (applicationId: string, requested: boolean) =>
    upsert
      .mutateAsync({ applicationId, body: { requested } })
      .then(() =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.interviews.all }),
          queryClient.invalidateQueries({
            queryKey: queryKeys.interviewBoard.all,
          }),
        ])
      )
      .catch((err) => toast(apiErrorDetail(err), { variant: 'error' }))

  // Grouped by role; unfinished first, then soonest scheduled — it's a work
  // queue, so the top of it should be the next interview to run.
  const sections = useMemo(() => {
    const rank = { draft: 0, none: 1, submitted: 2 }
    return roleIds
      .map((role) => ({
        role,
        rows: rows
          .filter((r) => r.application.role_id === role)
          .sort((a, b) => {
            const byState = rank[a.state] - rank[b.state]
            if (byState !== 0) return byState
            const aAt = a.interview?.scheduled_at
            const bAt = b.interview?.scheduled_at
            if (aAt && bAt && aAt !== bAt) return aAt.localeCompare(bAt)
            if (aAt !== bAt) return aAt ? -1 : 1
            return (
              a.application.full_name || a.application.user_nuid
            ).localeCompare(b.application.full_name || b.application.user_nuid)
          }),
      }))
      .filter((s) => s.rows.length > 0)
  }, [rows, roleIds])

  // Own review progress for the reviewing queue, in one request for the whole
  // list rather than one per row.
  const reviewingIds = useMemo(
    () => reviewingApplications.map((a) => a.id),
    [reviewingApplications]
  )
  const { data: reviewersByApplicationId } =
    useInterviewReviewersBulk(reviewingIds)

  // A reviewing row is gated on the interviewer submitting, then tracks the
  // viewer's *own* write-up — a row they've already reviewed shouldn't keep
  // reading as work to do.
  const reviewingRows = useMemo(
    () =>
      reviewingApplications.map((application) => {
        const interview = interviewByApplicationId?.[application.id]
        const own = reviewersByApplicationId?.[application.id]?.find(
          (r) => r.reviewer_nuid === interviewerNuid
        )
        const state: ReviewingState = !interviewSubmitted(interview)
          ? 'waiting'
          : own?.writeup_submitted_at
            ? 'submitted'
            : own?.writeup
              ? 'draft'
              : 'ready'
        return { application, interview, state }
      }),
    [
      reviewingApplications,
      interviewByApplicationId,
      reviewersByApplicationId,
      interviewerNuid,
    ]
  )
  const reviewedCount = reviewingRows.filter(
    (r) => r.state === 'submitted'
  ).length

  const reviewingSections = useMemo(() => {
    return roleIds
      .map((role) => ({
        role,
        rows: reviewingRows
          .filter((r) => r.application.role_id === role)
          // Actionable first — see REVIEWING_STATE's ranks.
          .sort((a, b) => {
            const byState =
              REVIEWING_STATE[a.state].rank - REVIEWING_STATE[b.state].rank
            if (byState !== 0) return byState
            return (
              a.application.full_name || a.application.user_nuid
            ).localeCompare(b.application.full_name || b.application.user_nuid)
          }),
      }))
      .filter((s) => s.rows.length > 0)
  }, [reviewingRows, roleIds])

  return (
    <PageContainer>
      <PageHeader
        title="My interviews"
        subtitle={
          <>
            {viewingOther
              ? `Applicants assigned to ${viewingName} to interview or review.`
              : 'Applicants assigned to you to interview or review.'}{' '}
            Click a row to open the applicant.
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-3">
            {isChief && (
              <Select value={viewingNuid} onValueChange={setViewingNuid}>
                <SelectTrigger
                  className="min-w-40 flex-1 sm:w-48 sm:flex-none"
                  aria-label="Viewing whose interviews"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={SELF}>Me</SelectItem>
                  {interviewers.map((u) => (
                    <SelectItem key={u.nuid} value={u.nuid}>
                      {u.full_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <Select
              value={activeRole}
              onValueChange={(val) => setActiveRole(val)}
            >
              <SelectTrigger
                className="min-w-40 flex-1 sm:w-48 sm:flex-none"
                aria-label="Filter by role"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All roles</SelectItem>
                {roleIds.map((r) => (
                  <SelectItem key={r} value={r}>
                    {roleLabel(r)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={cycleId} onValueChange={setCycleId}>
              <SelectTrigger
                className="min-w-40 flex-1 sm:w-40 sm:flex-none"
                aria-label="Filter by cycle"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {filter.cycles.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search name or NUID..."
              className="sm:w-60"
            />
          </div>
        }
      />

      {rows.length > 0 && (
        <div className="flex items-center gap-3">
          <ProgressBar
            value={interviewedCount}
            total={rows.length}
            className="w-40"
          />
          <span className="text-text-muted text-xs">
            {interviewedCount} of {rows.length} interviewed
          </span>
        </div>
      )}

      <div className="flex flex-col gap-3">
        <h2 className="text-text-default text-sm font-semibold">
          Interviewing
        </h2>
        {applicationsLoading ? (
          <LoadingText className="px-1" />
        ) : sections.length === 0 ? (
          <p className="text-text-faint px-1 text-sm">
            {debouncedSearch
              ? 'No interviewees match that search.'
              : viewingOther
                ? `Nothing assigned to ${viewingName} to interview yet.`
                : 'Nothing assigned to you yet. A chief assigns the applicants you interview.'}
          </p>
        ) : (
          sections.map(({ role, rows: roleRows }) => (
            <div key={role} className="flex flex-col gap-2">
              <SectionLabel as="h3">
                {roleLabel(role)} ({roleRows.length})
              </SectionLabel>
              <div className={TABLE_FRAME}>
                {roleRows.map(({ application, interview, state }) => (
                  <InterviewRow
                    key={application.id}
                    applicationId={application.id}
                    name={application.full_name || application.user_nuid}
                    email={application.email}
                    stage={application.stage}
                    scheduledAt={interview?.scheduled_at}
                    requestedAt={interview?.requested_at}
                    onToggleRequested={
                      viewingOther
                        ? undefined
                        : () =>
                            toggleRequested(
                              application.id,
                              !interview?.requested_at
                            )
                    }
                    state={state}
                  />
                ))}
              </div>
            </div>
          ))
        )}
      </div>

      {reviewingSections.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-text-default text-sm font-semibold">
              Reviewing
            </h2>
            <ProgressBar
              value={reviewedCount}
              total={reviewingRows.length}
              className="w-40"
            />
            <span className="text-text-muted text-xs">
              {reviewedCount} of {reviewingRows.length} reviewed
            </span>
          </div>
          {reviewingSections.map(({ role, rows: roleRows }) => (
            <div key={role} className="flex flex-col gap-2">
              <SectionLabel as="h3">
                {roleLabel(role)} ({roleRows.length})
              </SectionLabel>
              <div className={TABLE_FRAME}>
                {roleRows.map(({ application, state }) => (
                  // Still a real link (you can open the applicant either way),
                  // but visually recede until there's actually something to
                  // review — reduces the queue to "what can I act on now".
                  <ReviewRow
                    key={application.id}
                    href={`/my-interviews/${application.id}`}
                    name={application.full_name || application.user_nuid}
                    email={application.email}
                    stage={application.stage}
                    state={REVIEWING_STATE[state].badge}
                    stateLabel={REVIEWING_STATE[state].label}
                    stateTooltip={REVIEWING_STATE[state].tooltip}
                    className={
                      state === 'waiting' ? 'opacity-50 grayscale' : undefined
                    }
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </PageContainer>
  )
}
