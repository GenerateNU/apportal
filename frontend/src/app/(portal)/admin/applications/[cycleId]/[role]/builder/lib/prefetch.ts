import type { QueryClient } from '@tanstack/react-query'
import { getCycle } from '@/generated/cycles/cycles'
import type { RequestOptions } from '@/lib/api/orval-mutator'
import type { Cycle, Role } from '@/lib/api/types'
import { queryKeys } from '@/lib/queries/keys'
import {
  prefetchApplicationQuestions,
  prefetchInterviewForm,
  prefetchReviewQuestions,
  prefetchRoles,
} from '@/lib/queries/server-prefetch'

export async function prefetchFormBuilder(
  queryClient: QueryClient,
  cycleId: string,
  roleId: string,
  opts: RequestOptions
): Promise<{ cycle: Cycle; role: Role } | null> {
  const [cycle, roles] = await Promise.all([
    queryClient.fetchQuery({
      queryKey: queryKeys.cycles.detail(cycleId),
      queryFn: () => getCycle(cycleId, opts) as Promise<Cycle>,
    }),
    prefetchRoles(queryClient, opts),
    prefetchApplicationQuestions(queryClient, cycleId, roleId, opts),
    prefetchReviewQuestions(queryClient, cycleId, roleId, opts),
    prefetchInterviewForm(queryClient, cycleId, roleId, opts),
  ])
  const role = roles.find((r) => r.id === roleId && r.cycle_id === cycleId)
  return role ? { cycle, role } : null
}
