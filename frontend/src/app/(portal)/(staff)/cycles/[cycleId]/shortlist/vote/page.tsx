import { redirect } from 'next/navigation'
import { requireChief } from '../../components/ChiefPage'

export const dynamic = 'force-dynamic'

export default async function OldChiefVotePage({
  params,
  searchParams,
}: {
  params: Promise<{ cycleId: string }>
  searchParams: Promise<{ role?: string }>
}) {
  await requireChief()
  const [{ cycleId }, { role }] = await Promise.all([params, searchParams])
  redirect(`/cycles/${cycleId}/shortlist${role ? `/${role}/vote` : ''}`)
}
