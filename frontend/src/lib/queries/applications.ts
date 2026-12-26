import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  createApplication,
  getApplication,
  getApplicationSummary,
  listAssignments,
  listCycleApplications,
  listMyApplications,
  updateApplication,
  setApplicantReturner,
} from '@/generated/applications/applications'
import type { RequestOptions } from '@/lib/api/orval-mutator'
import type {
  ApplicationsOutputBody,
  ListAssignmentsKind,
  ListCycleApplicationsParams,
  ListCycleApplicationsReturner,
} from '@/generated/model'
import type {
  AnswerFilterParam,
  Application,
  ApplicationStage,
  ApplicationSummary,
} from '@/lib/api/types'
import type {
  InterviewAnswerFilter,
  ScoreFilter,
} from '@/lib/candidate-views/config'
import { queryKeys } from './keys'
import { ReturnerKind } from '@/lib/returner'

// true: been in Generate; 'role': accepted to this role before; false: first-timers.
export type ReturnerParam = boolean | 'role'
export interface ApplicationListParams {
  cycle_id?: string
  user_nuid?: string
  assigned_to?: string
  // Applications this reviewer is assigned to interview — the interview-side
  // counterpart of assigned_to.
  interviewer_nuid?: string
  // Applications this lead is assigned to review the interview recording of —
  // the reviewer-side counterpart of interviewer_nuid.
  recording_reviewer_nuid?: string
  stage?: ApplicationStage
  // Comma-separated any-of counterparts of stage/role_id, and the interview
  // ratings filter — all built by the filter menu.
  stages?: string
  role_id?: string
  role_ids?: string
  rating_filters?: string
  answer_filters?: AnswerFilterParam[]
  returner?: ReturnerParam
  // Comma-separated cycle tag ids; matches applications with any of them.
  tag_ids?: string
  // Substring match on the applicant's name, NUID, or email. Server-side
  // because it has to narrow the whole match, not just the fetched page.
  search?: string
  // Omit to fetch every match. Paging is opt-in: the review queues and the
  // assignment planner all need the full set.
  limit?: number
  cursor?: string
  // Candidate views: interview-form filters, plus extra per-row values and a sort.
  interview_answer_filters?: InterviewAnswerFilter[]
  score_filters?: ScoreFilter[]
  columns?: string
  sort?: string
}

// fetchApplicationPage is the shared queryFn. The cache always holds the whole
// envelope so a paging caller can read `total` and `stage_counts`; hooks that
// only want the rows unwrap it on the way out, which leaves the cached shape
// (and so the server prefetch in each page.tsx) identical for both.
export async function fetchApplicationPage(
  params: ApplicationListParams = {},
  opts?: RequestOptions
): Promise<ApplicationsOutputBody> {
  const {
    cycle_id,
    user_nuid,
    assigned_to,
    interviewer_nuid,
    recording_reviewer_nuid,
    ...filters
  } = params
  if (user_nuid) {
    return (await listMyApplications(
      { cycle_id, role_id: filters.role_id },
      opts
    )) as ApplicationsOutputBody
  }
  if (!cycle_id) throw new Error('Listing applications needs a cycle')
  const assignment: [ListAssignmentsKind, string] | null = assigned_to
    ? ['review', assigned_to]
    : interviewer_nuid
      ? ['interview', interviewer_nuid]
      : recording_reviewer_nuid
        ? ['recording_review', recording_reviewer_nuid]
        : null
  const query = toListParams(filters)
  if (assignment) {
    return (await listAssignments(
      cycle_id,
      { ...query, kind: assignment[0], nuid: assignment[1] },
      opts
    )) as ApplicationsOutputBody
  }
  return (await listCycleApplications(
    cycle_id,
    query,
    opts
  )) as ApplicationsOutputBody
}

export function useApplications(
  params?: ApplicationListParams,
  opts?: RequestOptions,
  // `enabled` lets a caller hold the request until its filters are actually
  // known. Omitting a filter isn't the same as not having it yet: the backend
  // ignores empty filter values, so a half-built params object silently
  // fetches every application.
  { enabled = true }: { enabled?: boolean } = {}
) {
  return useQuery({
    queryKey: queryKeys.applications.list(params),
    queryFn: () => fetchApplicationPage(params, opts),
    select: (data) => (data.applications ?? []) as ApplicationSummary[],
    enabled,
  })
}

// The whole envelope, for callers that need the requested `columns` alongside the rows.
export function useApplicationPage(
  params?: ApplicationListParams,
  opts?: RequestOptions,
  { enabled = true }: { enabled?: boolean } = {}
) {
  return useQuery({
    queryKey: queryKeys.applications.list(params),
    queryFn: () => fetchApplicationPage(params, opts),
    enabled,
  })
}

// useInfiniteApplications walks the same paged endpoint one cursor at a time,
// accumulating rows for a scroll-to-load table. `params` carries the page size
// but never the cursor, so every filter change starts a fresh scroll from the top.
export function useInfiniteApplications(
  params?: ApplicationListParams,
  opts?: RequestOptions,
  { enabled = true }: { enabled?: boolean } = {}
) {
  const query = useInfiniteQuery({
    queryKey: queryKeys.applications.infiniteList(params),
    queryFn: ({ pageParam }) =>
      fetchApplicationPage({ ...params, cursor: pageParam }, opts),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.next_cursor || undefined,
    enabled,
  })

  const pages = query.data?.pages ?? []
  return {
    ...query,
    applications: pages.flatMap(
      (p) => (p.applications ?? []) as ApplicationSummary[]
    ),
    // Ids grouped the way they were fetched, so anything loaded per-row
    // alongside them (answers) can be batched one request per page instead of
    // one per row — and appending a page leaves earlier batches cached.
    applicationIdPages: pages.map((p) =>
      (p.applications ?? []).map((a) => a.id)
    ),
    total: pages[0]?.total ?? 0,
    stageCounts: pages[0]?.stage_counts ?? {},
  }
}

export function useApplicationSummary(cycleId: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.applications.summary(cycleId),
    queryFn: async () => (await getApplicationSummary(cycleId)).positions ?? [],
    enabled: enabled && !!cycleId,
  })
}

// Two params don't cross the wire as they're typed here. answer_filters is
// the one list-of-objects param on this endpoint, and neither axios's bracket
// encoding nor a repeated key binds to a struct slice server-side, so it goes
// as JSON. returner goes as "true"/"false" rather than a bool so an omitted
// param stays distinguishable from an explicit false. Everything else passes
// through untouched.
function toListParams(
  params: Omit<
    ApplicationListParams,
    | 'cycle_id'
    | 'user_nuid'
    | 'assigned_to'
    | 'interviewer_nuid'
    | 'recording_reviewer_nuid'
  >
): ListCycleApplicationsParams {
  const {
    answer_filters,
    returner,
    interview_answer_filters,
    score_filters,
    ...rest
  } = params
  return {
    ...rest,
    ...(answer_filters?.length
      ? { answer_filters: JSON.stringify(answer_filters) }
      : {}),
    ...(interview_answer_filters?.length
      ? { interview_answer_filters: JSON.stringify(interview_answer_filters) }
      : {}),
    ...(score_filters?.length
      ? { score_filters: JSON.stringify(score_filters) }
      : {}),
    ...(returner === undefined
      ? {}
      : { returner: String(returner) as ListCycleApplicationsReturner }),
  }
}

export function useApplication(id: string, opts?: RequestOptions) {
  return useQuery({
    queryKey: queryKeys.applications.detail(id),
    queryFn: () => getApplication(id, opts) as Promise<Application>,
    enabled: !!id,
  })
}

export function useCreateApplication() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: {
      body: Parameters<typeof createApplication>[0]
      opts?: RequestOptions
    }) => createApplication(vars.body, vars.opts),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.applications.lists(),
      })
    },
  })
}

export function useUpdateApplication() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: {
      id: string
      body: Parameters<typeof updateApplication>[1]
      opts?: RequestOptions
    }) => updateApplication(vars.id, vars.body, vars.opts),
    onSuccess: (data, vars) => {
      // PATCH doesn't derive the returner flags; keep the ones GET filled in.
      queryClient.setQueryData<typeof data>(
        queryKeys.applications.detail(vars.id),
        (old) =>
          old
            ? {
                ...data,
                returner: old.returner,
                role_returner: old.role_returner,
                returner_kind: old.returner_kind,
              }
            : data
      )
      queryClient.invalidateQueries({
        queryKey: queryKeys.applications.lists(),
      })
    },
  })
}

export function useWithdrawApplication(cycleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (applicationId: string) =>
      updateApplication(applicationId, { stage: 'withdrawn' }),
    onSuccess: () => {
      for (const key of [
        queryKeys.applications.all,
        queryKeys.decisions.listsForCycle(cycleId),
        queryKeys.leadAssignments.all,
        queryKeys.interviews.all,
        queryKeys.interviewBoard.all,
        queryKeys.reviewBoard.all,
        queryKeys.interviewReviewAssignments.all,
        queryKeys.reviewRanking.all,
        queryKeys.workflow.all,
      ])
        void queryClient.invalidateQueries({ queryKey: key })
    },
  })
}

// The flag lives on the applicant, so every list that shows their badge is stale.
export function useSetReturner(applicationId: string, applicantNuid: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (kind: ReturnerKind | null) =>
      setApplicantReturner(applicationId, { returner_kind: kind }),
    onSuccess: (data) => {
      queryClient.setQueryData(
        queryKeys.applications.detail(applicationId),
        data
      )
      for (const key of [
        queryKeys.applicants.detail(applicantNuid),
        queryKeys.applications.lists(),
        queryKeys.reviewBoard.all,
        queryKeys.interviewBoard.all,
        queryKeys.preferenceLists.all,
      ])
        void queryClient.invalidateQueries({ queryKey: key })
    },
  })
}
