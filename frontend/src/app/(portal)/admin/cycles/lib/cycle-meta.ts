import type { CycleStatus } from '@/lib/api/types'

export const CYCLE_STATUS: Record<
  CycleStatus,
  { label: string; dot: string; badge: string }
> = {
  draft: {
    label: 'Draft',
    dot: 'bg-status-draft',
    badge: 'bg-status-draft/15 text-text-muted',
  },
  open: {
    label: 'Open',
    dot: 'bg-status-open',
    badge: 'bg-status-open/15 text-status-open',
  },
  closed: {
    label: 'Closed',
    dot: 'bg-status-closed',
    badge: 'bg-status-closed/15 text-status-closed',
  },
  archived: {
    label: 'Archived',
    dot: 'bg-status-archived',
    badge: 'bg-status-archived/20 text-text-muted',
  },
}

// Open and close come from the cycle's workflow; here a closed cycle can only be archived or restored.
// A closed cycle can also be reopened, which the backend confirms as an override.
export function statusChoices(current: CycleStatus): CycleStatus[] {
  if (current === 'closed') return ['closed', 'archived', 'open']
  return current === 'archived' ? ['closed', 'archived'] : [current]
}

// application_type is a separate enum from applicant role (member/lead/chief).
export const APPLICATION_TYPES = [
  { value: 'member', label: 'Member' },
  { value: 'lead', label: 'Lead' },
  { value: 'chief', label: 'Chief' },
] as const

export type ApplicationType = (typeof APPLICATION_TYPES)[number]['value']

export const APPLICATION_TYPE_LABEL: Record<ApplicationType, string> = {
  member: 'Member',
  lead: 'Lead',
  chief: 'Chief',
}
