import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useMemo } from 'react'
import {
  getInterview,
  listInterviewsBulk,
  upsertInterview,
} from '@/generated/interviews/interviews'
import { APIError } from '@/lib/api/client'
import type { RequestOptions } from '@/lib/api/orval-mutator'
import type { Interview } from '@/lib/api/types'
import { queryKeys } from './keys'

// The backend 404s until the interviewer has saved a write-up — that's not an
// error here, just the "not started" state. Resolves to null rather than
// undefined: TanStack rejects a queryFn that resolves to undefined (it can't
// tell that apart from "still loading"), which would otherwise throw on every
// application that hasn't been interviewed yet.
async function fetchInterview(
  applicationId: string,
  option?: string,
  opts?: RequestOptions
) {
  try {
    return (await getInterview(
      applicationId,
      option ? { option } : undefined,
      opts
    )) as Interview
  } catch (err) {
    if (err instanceof APIError && err.status === 404) return null
    throw err
  }
}

// option picks one of an applicant's per-discipline interviews; omitted, the
// backend returns yours, else the first.
export function useInterview(
  applicationId: string,
  option?: string,
  opts?: RequestOptions
) {
  return useQuery({
    queryKey: queryKeys.interviews.detail(applicationId, option),
    queryFn: () => fetchInterview(applicationId, option, opts),
    enabled: !!applicationId,
  })
}

export function useApplicationInterviews(applicationId: string) {
  return useQuery({
    queryKey: [...queryKeys.interviews.details(), applicationId, 'all'],
    queryFn: async () =>
      ((await listInterviewsBulk({ application_ids: applicationId })) ??
        []) as Interview[],
    enabled: !!applicationId,
  })
}

const RATING_RANK = ['do_not_hire', 'neutral', 'good', 'great', 'must_hire']

// With an interview per discipline, an applicant's summary is their best-rated one.
function better(a: Interview | null | undefined, b: Interview) {
  if (!a) return b
  return RATING_RANK.indexOf(b.rating ?? '') >
    RATING_RANK.indexOf(a.rating ?? '')
    ? b
    : a
}

// Fetches interviews for several batches of applications — one request per
// batch, not one per application. Each response is written back to the
// per-application entries useInterview reads, so opening one afterwards is a
// cache hit rather than a fresh request.
export function useInterviewsByApplicationIdBatches(
  applicationIdBatches: string[][],
  opts?: RequestOptions
) {
  const queryClient = useQueryClient()
  return useQueries({
    queries: applicationIdBatches.map((applicationIds) => ({
      queryKey: queryKeys.interviews.bulk(applicationIds),
      queryFn: async () => {
        const interviews = ((await listInterviewsBulk(
          { application_ids: applicationIds.join(',') },
          opts
        )) ?? []) as Interview[]

        const byApplicationId: Record<string, Interview | null> = {}
        // An application with no interview still needs an entry, or its row
        // can't tell "not started" from "not loaded". null (not undefined) for
        // the same reason as fetchInterview above — setQueryData silently
        // no-ops on undefined, which would leave these individual cache
        // entries never actually seeded.
        for (const id of applicationIds) byApplicationId[id] = null
        for (const interview of interviews) {
          const id = interview.application_id
          byApplicationId[id] = better(byApplicationId[id], interview)
          queryClient.setQueryData(
            queryKeys.interviews.detail(id, interview.route_option),
            interview
          )
        }
        return byApplicationId
      },
      enabled: applicationIds.length > 0,
    })),
  })
}

export function useUpsertInterview() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: {
      applicationId: string
      option?: string
      body: Parameters<typeof upsertInterview>[1]
      opts?: RequestOptions
    }) =>
      upsertInterview(
        vars.applicationId,
        vars.body,
        vars.option ? { option: vars.option } : undefined,
        vars.opts
      ),
    onSuccess: (data, vars) => {
      queryClient.setQueryData(
        queryKeys.interviews.detail(vars.applicationId, vars.option),
        data
      )
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.interviews.details(), vars.applicationId],
      })
      // Submitting may have advanced the application's stage, so the lists
      // (e.g. the chief-review queue) need to catch up too.
      queryClient.invalidateQueries({
        queryKey: queryKeys.applications.lists(),
      })
      queryClient.invalidateQueries({
        queryKey: queryKeys.applications.detail(vars.applicationId),
      })
    },
  })
}

export function interviewSubmitted(interview: Interview | null | undefined) {
  return !!interview?.submitted_at
}

export const MAX_BULK_APPLICATIONS = 200

export function chunkIds(ids: string[]): string[][] {
  const out: string[][] = []
  for (let i = 0; i < ids.length; i += MAX_BULK_APPLICATIONS) {
    out.push(ids.slice(i, i + MAX_BULK_APPLICATIONS))
  }
  return out
}

// mine: prefer the interview this person is on, for applicants with one per discipline.
export function useInterviewsByApplicationIds(
  applicationIds: string[],
  opts?: RequestOptions,
  mine?: string
) {
  const queryClient = useQueryClient()
  const batches = useMemo(() => chunkIds(applicationIds), [applicationIds])
  const queries = useInterviewsByApplicationIdBatches(batches, opts)
  const data = useMemo(() => {
    if (queries.some((q) => !q.data)) return undefined
    const out = Object.assign({}, ...queries.map((q) => q.data)) as Record<
      string,
      Interview | null
    >
    if (!mine) return out
    for (const id of Object.keys(out)) {
      const own = queryClient
        .getQueriesData<Interview | null>({
          queryKey: [...queryKeys.interviews.details(), id],
        })
        .map(([, d]) => d)
        .find((d) => d?.interviewers?.some((x) => x.interviewer_nuid === mine))
      if (own) out[id] = own
    }
    return out
  }, [queries, queryClient, mine])
  return { data, isLoading: queries.some((q) => q.isLoading) }
}
