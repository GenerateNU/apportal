import { describe, expect, it } from 'vitest'
import type { StaffAccess } from '@/lib/auth/staff'
import { managesCycle, peerReviewsHidden } from './blind-review'

const lead: StaffAccess = {
  isAdmin: false,
  isChief: true,
  isStaff: true,
  chiefCycleIds: ['other-cycle'],
  staffCycleIds: ['c1', 'other-cycle'],
}

describe('managesCycle', () => {
  it('is per cycle: chief elsewhere is still a lead here', () => {
    expect(managesCycle(lead, 'c1')).toBe(false)
    expect(managesCycle(lead, 'other-cycle')).toBe(true)
  })

  it('admins manage every cycle', () => {
    expect(managesCycle({ ...lead, isAdmin: true }, 'c1')).toBe(true)
  })
})

describe('peerReviewsHidden', () => {
  it('hides peers until your own review is submitted', () => {
    expect(peerReviewsHidden(undefined, false)).toBe(true)
    expect(peerReviewsHidden({ submitted_at: undefined }, false)).toBe(true)
    expect(
      peerReviewsHidden({ submitted_at: '2026-12-01T00:00:00Z' }, false)
    ).toBe(false)
  })

  it('never hides for someone who manages the cycle', () => {
    expect(peerReviewsHidden(undefined, true)).toBe(false)
  })
})
