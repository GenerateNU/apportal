import { redirect } from 'next/navigation'
import { requireChief } from '../components/ChiefPage'
import { ReviewsClient } from './components/ReviewsClient'

export const dynamic = 'force-dynamic'

export default async function ReviewsPage({
  params,
  searchParams,
}: {
  params: Promise<{ cycleId: string }>
  searchParams: Promise<{ role?: string }>
}) {
  await requireChief()
  const [{ cycleId }, { role }] = await Promise.all([params, searchParams])
  if (role) redirect(`/cycles/${cycleId}/assign-reviewers/${role}`)
  return <ReviewsClient />
}
