import { requireChief } from '../../components/ChiefPage'
import { CutoffClient } from '../components/CutoffClient'

export const dynamic = 'force-dynamic'

export default async function ShortlistRolePage({
  params,
}: {
  params: Promise<{ roleId: string }>
}) {
  await requireChief()
  const { roleId } = await params
  return <CutoffClient roleId={roleId} />
}
