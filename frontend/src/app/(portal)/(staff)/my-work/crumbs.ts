import type { Crumb } from '@/components/ui/breadcrumbs'
import { cycleHref } from '@/lib/cycle-paths'

export type MyWorkPhase =
  | 'reviews'
  | 'interviews'
  | 'interviewReviews'
  | 'preference'
  | 'draft'
  | 'feedback'

export const PHASE_LABEL: Record<MyWorkPhase, string> = {
  reviews: 'Reviews',
  interviews: 'Interviews',
  interviewReviews: 'Interview reviews',
  preference: 'Preference list',
  draft: 'Draft',
  feedback: 'Feedback',
}

export function myWorkHref(cycleId: string, phase: MyWorkPhase) {
  return cycleHref(cycleId, `/cycle/my-work?phase=${phase}`)
}

export function myWorkCrumbs(
  cycleId: string,
  phase: MyWorkPhase,
  current?: string
): Crumb[] {
  if (current === undefined) return [{ label: PHASE_LABEL[phase] }]
  return [
    { label: PHASE_LABEL[phase], href: myWorkHref(cycleId, phase) },
    { label: current },
  ]
}
