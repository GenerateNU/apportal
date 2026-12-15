'use client'

import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast'
import { apiErrorDetail } from '@/lib/api/client'
import { useSkipReview } from '@/lib/queries/review-ranking'
import type { ApplicationStage } from '@/generated/model/applicationStage'

const IN_REVIEW: ApplicationStage[] = [
  'submitted',
  'lead_review',
  'chief_review',
]

// The backend answers with a confirm-override prompt, so there's no confirm here.
export function SkipReviewButton({
  applicationId,
  cycleId,
  stage,
}: {
  applicationId: string
  cycleId: string
  stage?: ApplicationStage
}) {
  const skip = useSkipReview(cycleId)
  const toast = useToast()
  if (!stage || !IN_REVIEW.includes(stage)) return null

  return (
    <Button
      size="sm"
      variant="outline"
      disabled={skip.isPending}
      onClick={() =>
        skip.mutate([applicationId], {
          onSuccess: () => toast('Moved to interviews'),
          onError: (err) => {
            const detail = apiErrorDetail(err)
            if (detail) toast(detail, { variant: 'error' })
          },
        })
      }
    >
      Skip to interviews
    </Button>
  )
}
