import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from '@tanstack/react-query'
import { getServerRequestOptions } from '@/lib/api/server-request-options'
import { prefetchApplicationHub } from '@/lib/queries/server-prefetch'
import { requireChief } from '../components/ChiefPage'
import { ApplicationHubClient } from './components/ApplicationHubClient'

export const dynamic = 'force-dynamic'

export default async function ApplicationHubPage({
  params,
}: {
  params: Promise<{ cycleId: string }>
}) {
  const queryClient = new QueryClient()
  const [{ cycleId }, opts] = await Promise.all([
    params,
    getServerRequestOptions(),
  ])
  await Promise.all([
    requireChief(),
    prefetchApplicationHub(queryClient, cycleId, opts),
  ])
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <ApplicationHubClient />
    </HydrationBoundary>
  )
}
