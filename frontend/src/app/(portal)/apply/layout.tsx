import { requireSignedIn } from '@/lib/auth/guards'

export default async function ApplyLayout({
  children,
}: {
  children: React.ReactNode
}) {
  await requireSignedIn()
  return children
}
