import { redirect } from 'next/navigation'
import { cycleRedirect } from '@/lib/auth/default-cycle'

export const dynamic = 'force-dynamic'

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  redirect(await cycleRedirect('my-interviews', await searchParams))
}
