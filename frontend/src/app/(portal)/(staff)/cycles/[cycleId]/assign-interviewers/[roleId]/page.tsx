import { requireChief } from '../../components/ChiefPage'
import { InterviewAssignClient } from '../components/InterviewAssignClient'

export const dynamic = 'force-dynamic'

export default async function InterviewBoardPage({
  params,
}: {
  params: Promise<{ roleId: string }>
}) {
  await requireChief()
  const { roleId } = await params
  return <InterviewAssignClient roleId={roleId} />
}
