import { redirect } from 'next/navigation'
import { requireChief } from '../components/ChiefPage'
import { InterviewAssignClient } from './components/InterviewAssignClient'

export const dynamic = 'force-dynamic'

export default async function InterviewersPage({
  params,
  searchParams,
}: {
  params: Promise<{ cycleId: string }>
  searchParams: Promise<{ role?: string }>
}) {
  await requireChief()
  const [{ cycleId }, { role }] = await Promise.all([params, searchParams])
  if (role) redirect(`/cycles/${cycleId}/assign-interviewers/${role}`)
  return <InterviewAssignClient />
}
