import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from '@tanstack/react-query'
import { fetchApplicationPage } from '@/lib/queries/applications'
import { listCycles } from '@/generated/cycles/cycles'
import { getServerRequestOptions } from '@/lib/api/server-request-options'
import type { Cycle } from '@/lib/api/types'
import { queryKeys } from '@/lib/queries/keys'
import { MyInterviewsClient } from '@/app/(portal)/(staff)/my-interviews/components/MyInterviewsClient'
import { getServerCurrentUser } from '@/lib/auth/server-user'

export const dynamic = 'force-dynamic'

export default async function MyInterviewsPage({
  params,
}: {
  params: Promise<{ cycleId: string }>
}) {
  const queryClient = new QueryClient()
  const requestOptions = await getServerRequestOptions()

  const [me, { cycleId }] = await Promise.all([
    getServerCurrentUser(),
    params,
    queryClient.prefetchQuery({
      queryKey: queryKeys.cycles.list(),
      queryFn: async () =>
        ((await listCycles(undefined, requestOptions)) ?? []) as Cycle[],
    }),
  ])

  {
    const interviewingParams = { interviewer_nuid: me.nuid, cycle_id: cycleId }
    const reviewingParams = {
      recording_reviewer_nuid: me.nuid,
      cycle_id: cycleId,
    }
    await Promise.all([
      queryClient.prefetchQuery({
        queryKey: queryKeys.applications.list(interviewingParams),
        queryFn: () => fetchApplicationPage(interviewingParams, requestOptions),
      }),
      queryClient.prefetchQuery({
        queryKey: queryKeys.applications.list(reviewingParams),
        queryFn: () => fetchApplicationPage(reviewingParams, requestOptions),
      }),
    ])
  }

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <MyInterviewsClient />
    </HydrationBoundary>
  )
}
