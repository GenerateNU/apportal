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
import { ReviewQueueClient } from '@/app/(portal)/(staff)/my-reviews/components/ReviewQueueClient'
import { getServerCurrentUser } from '@/lib/auth/server-user'

export const dynamic = 'force-dynamic'

export default async function ReviewQueuePage({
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
    const params = { assigned_to: me.nuid, cycle_id: cycleId }
    await queryClient.prefetchQuery({
      queryKey: queryKeys.applications.list(params),
      queryFn: () => fetchApplicationPage(params, requestOptions),
    })
  }

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <ReviewQueueClient />
    </HydrationBoundary>
  )
}
