import { listCycles } from '@/generated/cycles/cycles'
import { getServerRequestOptions } from '@/lib/api/server-request-options'
import type { Cycle } from '@/lib/api/types'
import { getServerStaffAccess } from '@/lib/auth/server-user'
import { scopeCycles } from '@/lib/cycle-scope'
import { defaultPipelineCycleId } from '@/lib/cycles'

export async function defaultStaffCycleId(): Promise<string | null> {
  const [access, opts] = await Promise.all([
    getServerStaffAccess(),
    getServerRequestOptions(),
  ])
  const cycles = ((await listCycles(undefined, opts)) ?? []) as Cycle[]
  return defaultPipelineCycleId(
    scopeCycles(cycles, access, access.isChief ? 'chief' : 'lead')
  )
}

export async function cycleRedirect(
  section: string,
  searchParams: Record<string, string | string[] | undefined>
): Promise<string> {
  const cycleId = await defaultStaffCycleId()
  if (!cycleId) return '/applicant/applications'
  const query = new URLSearchParams()
  for (const [k, v] of Object.entries(searchParams)) {
    for (const one of Array.isArray(v) ? v : v === undefined ? [] : [v]) {
      query.append(k, one)
    }
  }
  const q = query.toString()
  return `/cycles/${cycleId}/${section}${q ? `?${q}` : ''}`
}
