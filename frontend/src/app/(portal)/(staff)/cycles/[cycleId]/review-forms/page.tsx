import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from '@tanstack/react-query'
import { getServerRequestOptions } from '@/lib/api/server-request-options'
import { prefetchReviewQuestions } from '@/lib/queries/server-prefetch'
import { requireChief } from '../components/ChiefPage'
import { ReviewFormsClient } from './components/ReviewFormsClient'

export const dynamic = 'force-dynamic'

export default async function ReviewFormsPage({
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
    prefetchReviewQuestions(queryClient, cycleId, undefined, opts),
  ])
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <ReviewFormsClient />
    </HydrationBoundary>
  )
}
