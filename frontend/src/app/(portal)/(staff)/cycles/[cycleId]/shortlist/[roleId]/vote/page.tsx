import { requireChief } from '../../../components/ChiefPage'
import { VoteQueueClient } from '../../vote/VoteQueueClient'

export const dynamic = 'force-dynamic'

export default async function ChiefVotePage({
  params,
}: {
  params: Promise<{ roleId: string }>
}) {
  await requireChief()
  const { roleId } = await params
  return <VoteQueueClient roleId={roleId} />
}
