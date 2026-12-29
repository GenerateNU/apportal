'use client'

import { Checkbox } from '@/components/ui/checkbox'
import { useToast } from '@/components/ui/toast'
import { apiErrorDetail, OverrideDeclined } from '@/lib/api/client'
import { managesCycle } from '@/lib/blind-review'
import { useStaffAccess } from '@/lib/queries/cycle-staff'
import {
  useReviewGates,
  useSetReviewRelease,
  type ReviewKind,
} from '@/lib/queries/review-gates'

const COPY: Record<ReviewKind, { label: string; hint: string }> = {
  written: {
    label: 'Leads can see everyone’s reviews',
    hint: 'Otherwise a lead sees other reviews of an applicant only after submitting their own.',
  },
  recording: {
    label: 'Recording reviewers can see each other’s write-ups',
    hint: 'Otherwise each reviewer sees only their own.',
  },
}

export function ReviewSharing({
  cycleId,
  roleId,
  kind,
}: {
  cycleId: string
  roleId: string
  kind: ReviewKind
}) {
  const { data: gates } = useReviewGates(cycleId)
  const set = useSetReviewRelease(cycleId)
  const toast = useToast()
  const access = useStaffAccess()
  const gate = gates?.find((g) => g.role_id === roleId && g.kind === kind)
  if (!gate || !managesCycle(access, cycleId)) return null
  const id = `share-${kind}-${roleId}`

  return (
    <div className="flex items-start gap-2.5">
      <Checkbox
        id={id}
        className="mt-0.5"
        checked={gate.released}
        disabled={set.isPending}
        onCheckedChange={(v) =>
          set
            .mutateAsync({ roleId, kind, released: v === true })
            .catch((err) => {
              if (!(err instanceof OverrideDeclined))
                toast(apiErrorDetail(err), { variant: 'error' })
            })
        }
      />
      <label htmlFor={id} className="flex flex-col gap-0.5">
        <span className="text-ink text-sm font-medium">{COPY[kind].label}</span>
        <span className="text-text-subtle text-xs">{COPY[kind].hint}</span>
      </label>
    </div>
  )
}
