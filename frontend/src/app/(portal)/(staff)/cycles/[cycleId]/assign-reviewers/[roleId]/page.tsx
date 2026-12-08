import { requireChief } from '../../components/ChiefPage'
import { ReviewsClient } from '../components/ReviewsClient'

export const dynamic = 'force-dynamic'

export default async function ReviewBoardPage({
  params,
}: {
  params: Promise<{ roleId: string }>
}) {
  await requireChief()
  const { roleId } = await params
  return <ReviewsClient roleId={roleId} />
}
