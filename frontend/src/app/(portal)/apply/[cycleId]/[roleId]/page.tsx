import { notFound } from 'next/navigation'
import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from '@tanstack/react-query'
import { listCycleChallenges } from '@/generated/code-challenges/code-challenges'
import { getCycle } from '@/generated/cycles/cycles'
import { listCycleQuestions } from '@/generated/questions/questions'
import { getServerRequestOptions } from '@/lib/api/server-request-options'
import { requireSignedIn } from '@/lib/auth/guards'
import { queryKeys } from '@/lib/queries/keys'
import { prefetchRoles } from '@/lib/queries/server-prefetch'
import { NewApplicationForm } from '@/app/(portal)/applicant/applications/new/components/NewApplicationForm'

export const dynamic = 'force-dynamic'

export default async function ApplyPage({
  params,
}: {
  params: Promise<{ cycleId: string; roleId: string }>
}) {
  const { cycleId, roleId: role } = await params
  await requireSignedIn()

  const queryClient = new QueryClient()
  const requestOptions = await getServerRequestOptions()

  const [cycle, roles] = await Promise.all([
    queryClient.fetchQuery({
      queryKey: queryKeys.cycles.detail(cycleId),
      queryFn: () => getCycle(cycleId, requestOptions),
    }),
    prefetchRoles(queryClient, requestOptions),
    queryClient.prefetchQuery({
      queryKey: queryKeys.questions.list(cycleId, role),
      queryFn: () =>
        listCycleQuestions(cycleId, { role_id: role }, requestOptions),
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.challenges.list(cycleId, role),
      queryFn: () =>
        listCycleChallenges(cycleId, { role_id: role }, requestOptions),
    }),
  ])
  if (!roles.some((r) => r.id === role && r.cycle_id === cycleId)) {
    notFound()
  }

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <NewApplicationForm
        cycleId={cycleId}
        cycleName={cycle.name}
        role={role}
      />
    </HydrationBoundary>
  )
}
