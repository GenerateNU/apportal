import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from '@tanstack/react-query'
import { getServerRequestOptions } from '@/lib/api/server-request-options'
import { prefetchInterviewForm } from '@/lib/queries/server-prefetch'
import { requireChief } from '../components/ChiefPage'
import { InterviewFormsClient } from './components/InterviewFormsClient'

export const dynamic = 'force-dynamic'

export default async function InterviewFormsPage({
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
    prefetchInterviewForm(queryClient, cycleId, undefined, opts),
  ])
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <InterviewFormsClient />
    </HydrationBoundary>
  )
}
