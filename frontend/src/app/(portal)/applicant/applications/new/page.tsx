import { notFound, redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'

export default async function NewApplicationPage({
  searchParams,
}: {
  searchParams: Promise<{ cycle?: string; role?: string; from?: string }>
}) {
  const { cycle, role, from } = await searchParams
  if (!cycle || !role) notFound()
  redirect(`/apply/${cycle}/${role}${from ? `?from=${from}` : ''}`)
}
