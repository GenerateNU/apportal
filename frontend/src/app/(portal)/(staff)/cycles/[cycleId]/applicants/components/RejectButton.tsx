'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useToast } from '@/components/ui/toast'
import { apiErrorDetail } from '@/lib/api/client'
import { useRejectApplication } from '@/lib/queries/decisions'
import type { ApplicationStage } from '@/generated/model/applicationStage'

const CLOSED: ApplicationStage[] = ['draft', 'accepted', 'withdrawn']

export function RejectButton({
  applicationId,
  cycleId,
  name,
  stage,
}: {
  applicationId: string
  cycleId: string
  name?: string
  stage?: ApplicationStage
}) {
  const reject = useRejectApplication(cycleId)
  const toast = useToast()
  const [open, setOpen] = useState(false)
  if (!stage || CLOSED.includes(stage)) return null

  const run = (undo: boolean) =>
    reject.mutate(
      { applicationId, undo },
      {
        onSuccess: () => {
          setOpen(false)
          toast(undo ? 'Rejection undone' : 'Rejected')
        },
        onError: (err) => {
          const detail = apiErrorDetail(err)
          if (detail) toast(detail, { variant: 'error' })
        },
      }
    )

  if (stage === 'rejected')
    return (
      <Button
        size="sm"
        variant="outline"
        disabled={reject.isPending}
        onClick={() => run(true)}
      >
        Undo reject
      </Button>
    )

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        className="text-red-700 hover:text-red-800"
        onClick={() => setOpen(true)}
      >
        Reject
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Reject ${name ?? 'this applicant'}?`}
        description="They leave the process now and anyone who hasn't finished reviewing or interviewing them is unassigned. Their rejection letter waits on the Feedback page; nothing is sent."
        confirmLabel="Reject"
        pending={reject.isPending}
        onConfirm={() => run(false)}
      />
    </>
  )
}
