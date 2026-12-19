import { requireChief } from '../../../components/ChiefPage'
import { VoteQueueClient } from '../../vote/VoteQueueClient'

export const dynamic = 'force-dynamic'

export default async function ChiefVoteApplicantPage({
  params,
}: {
  params: Promise<{ roleId: string; applicationId: string }>
}) {
  await requireChief()
  const { roleId, applicationId } = await params
  return <VoteQueueClient roleId={roleId} applicationId={applicationId} />
}
