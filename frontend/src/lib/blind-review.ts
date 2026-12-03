import type { StaffAccess } from '@/lib/auth/staff'
import type { PreferenceListStatus } from '@/lib/api/types'

// Mirrors the backend: chiefs and admins see everything, leads work blind.
export function managesCycle(access: StaffAccess, cycleId: string) {
  return access.isAdmin || access.chiefCycleIds.includes(cycleId)
}

export function peerReviewsHidden(
  own: { submitted_at?: string | null } | undefined,
  manages: boolean
) {
  return !manages && !own?.submitted_at
}

// myLists is only the caller's own groups, which is all a lead gets back.
export function otherTeamsHidden(
  myLists: { status: PreferenceListStatus }[],
  manages: boolean
) {
  return !manages && !myLists.some((l) => l.status === 'submitted')
}
