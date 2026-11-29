import { requireChief } from '../components/ChiefPage'
import { InterviewFormsClient } from './components/InterviewFormsClient'

export const dynamic = 'force-dynamic'

export default async function InterviewFormsPage() {
  await requireChief()
  return <InterviewFormsClient />
}
