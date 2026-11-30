import type { QueryClient } from '@tanstack/react-query'
import {
  getApplicationTemplate,
  listCycleApplicationTemplates,
} from '@/generated/application-templates/application-templates'
import { cycleTemplateSummary } from '@/generated/cycles/cycles'
import { getInterviewScript } from '@/generated/interview-script/interview-script'
import { listCycleQuestions } from '@/generated/questions/questions'
import { listCycleReviewQuestions } from '@/generated/review-questions/review-questions'
import { listUsers } from '@/generated/users/users'
import type { RequestOptions } from '@/lib/api/orval-mutator'
import type {
  ApplicationTemplate,
  Cycle,
  CycleRoleSummary,
  InterviewScript,
  ReviewQuestion,
  Role,
  User,
} from '@/lib/api/types'
import { fetchCycles, pickDefaultCycleId } from './cycles'
import { fetchInterviewForm } from './interview-forms'
import { normalizeScript } from './interview-script'
import { queryKeys } from './keys'
import { fetchRoles } from './roles'
import { cycleRoleIds, defaultRoleId } from '@/lib/roles'

export { cycleRoleIds, defaultRoleId }

// Server-only prefetches shared across pages. A failure falls back to letting
// the client fetch rather than failing the whole render.

export function prefetchCycles(
  queryClient: QueryClient,
  opts: RequestOptions
): Promise<Cycle[]> {
  return queryClient
    .fetchQuery({
      queryKey: queryKeys.cycles.list({}),
      queryFn: () => fetchCycles({}, opts),
    })
    .catch(() => [])
}

export function prefetchRoles(
  queryClient: QueryClient,
  opts: RequestOptions
): Promise<Role[]> {
  return queryClient
    .fetchQuery({
      queryKey: queryKeys.roles.list(),
      queryFn: () => fetchRoles(opts),
    })
    .catch(() => [])
}

// The interview-script view and editor resolve cycle and role the same way.
export async function prefetchInterviewScript(
  queryClient: QueryClient,
  searchParams: { cycle?: string; role?: string },
  opts: RequestOptions
) {
  const [cycles, roles] = await Promise.all([
    prefetchCycles(queryClient, opts),
    prefetchRoles(queryClient, opts),
  ])
  const cycleId = searchParams.cycle || pickDefaultCycleId(cycles)
  if (!cycleId) return
  const roleId = searchParams.role || defaultRoleId(roles, cycleId)
  if (!roleId) return
  await queryClient.prefetchQuery({
    queryKey: queryKeys.interviewScript.detail(cycleId, roleId),
    queryFn: async () =>
      normalizeScript(
        (await getInterviewScript(
          cycleId,
          { role_id: roleId },
          opts
        )) as InterviewScript
      ),
  })
}

// Matches the keys useLeads/useChiefs read.
export function prefetchUsersByRole(
  queryClient: QueryClient,
  role: 'lead' | 'chief',
  opts: RequestOptions
) {
  return queryClient.prefetchQuery({
    queryKey: [...queryKeys.users.lists(), role],
    queryFn: async () =>
      ((await listUsers({ role }, opts))?.users ?? []) as User[],
  })
}

export function prefetchInterviewForm(
  queryClient: QueryClient,
  cycleId: string,
  roleId: string | undefined,
  opts: RequestOptions
) {
  return queryClient.prefetchQuery({
    queryKey: queryKeys.interviewForms.detail(cycleId, roleId),
    queryFn: () => fetchInterviewForm(cycleId, roleId, opts),
  })
}

export function prefetchReviewQuestions(
  queryClient: QueryClient,
  cycleId: string,
  roleId: string | undefined,
  opts: RequestOptions
) {
  return queryClient.prefetchQuery({
    queryKey: queryKeys.reviewQuestions.list(cycleId, roleId),
    queryFn: async () =>
      ((await listCycleReviewQuestions(cycleId, { role_id: roleId }, opts)) ??
        []) as ReviewQuestion[],
  })
}

export function prefetchApplicationQuestions(
  queryClient: QueryClient,
  cycleId: string,
  roleId: string,
  opts: RequestOptions
) {
  return Promise.all([
    queryClient.prefetchQuery({
      queryKey: queryKeys.questions.list(cycleId, roleId),
      queryFn: () => listCycleQuestions(cycleId, { role_id: roleId }, opts),
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.applicationTemplates.detail(cycleId, roleId),
      queryFn: () => getApplicationTemplate(cycleId, { role_id: roleId }, opts),
    }),
  ])
}

export function prefetchApplicationHub(
  queryClient: QueryClient,
  cycleId: string,
  opts: RequestOptions
) {
  return Promise.all([
    queryClient.prefetchQuery({
      queryKey: queryKeys.cycles.templateSummary(cycleId),
      queryFn: async () =>
        ((await cycleTemplateSummary(cycleId, opts)) ??
          []) as CycleRoleSummary[],
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.applicationTemplates.cycleList(cycleId),
      queryFn: async () => {
        const templates = ((await listCycleApplicationTemplates(
          cycleId,
          opts
        )) ?? []) as ApplicationTemplate[]
        for (const t of templates) {
          queryClient.setQueryData(
            queryKeys.applicationTemplates.detail(t.cycle_id, t.role_id),
            t
          )
        }
        return templates
      },
    }),
  ])
}
