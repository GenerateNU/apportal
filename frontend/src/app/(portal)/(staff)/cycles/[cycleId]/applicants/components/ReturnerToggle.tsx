'use client'

import { useToast } from '@/components/ui/toast'
import { apiErrorDetail } from '@/lib/api/client'
import { useSetReturner } from '@/lib/queries/applications'

// Only the hand-set flag can be toggled; history from earlier cycles always counts.
export function ReturnerToggle({
  applicationId,
  applicantNuid,
  flagged,
  derived,
}: {
  applicationId: string
  applicantNuid: string
  flagged: boolean
  derived: boolean
}) {
  const set = useSetReturner(applicationId, applicantNuid)
  const toast = useToast()
  if (derived && !flagged) return null
  return (
    <button
      type="button"
      disabled={set.isPending}
      onClick={() =>
        set.mutate(!flagged, {
          onError: (err) =>
            toast(apiErrorDetail(err) || "Couldn't update", {
              variant: 'error',
            }),
        })
      }
      className="text-text-faint hover:text-text-muted text-xs underline-offset-2 hover:underline"
    >
      {flagged ? 'Unmark returner' : 'Mark returner'}
    </button>
  )
}
