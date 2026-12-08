import { redirect } from 'next/navigation'
import { requireChief } from '../components/ChiefPage'
import { CutoffClient } from './components/CutoffClient'

export const dynamic = 'force-dynamic'

export default async function CutoffPage({
  params,
  searchParams,
}: {
  params: Promise<{ cycleId: string }>
  searchParams: Promise<{ role?: string }>
}) {
  await requireChief()
  const [{ cycleId }, { role }] = await Promise.all([params, searchParams])
  if (role) redirect(`/cycles/${cycleId}/shortlist/${role}`)
  return <CutoffClient />
}
