'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useToast } from '@/components/ui/toast'
import { apiErrorDetail } from '@/lib/api/client'
import { useWithdrawApplication } from '@/lib/queries/applications'
import type { ApplicationStage } from '@/generated/model/applicationStage'

const CLOSED: ApplicationStage[] = ['draft', 'withdrawn']

export function WithdrawButton({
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
  const withdraw = useWithdrawApplication(cycleId)
  const toast = useToast()
  const [open, setOpen] = useState(false)
  if (!stage || CLOSED.includes(stage)) return null

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        Withdraw
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Withdraw ${name ?? 'this applicant'}?`}
        description="They leave the process for good and anyone who hasn't finished reviewing or interviewing them is unassigned. This can't be undone."
        confirmLabel="Withdraw"
        pending={withdraw.isPending}
        onConfirm={() =>
          withdraw.mutate(applicationId, {
            onSuccess: () => {
              setOpen(false)
              toast('Withdrawn')
            },
            onError: (err) => {
              const detail = apiErrorDetail(err)
              if (detail) toast(detail, { variant: 'error' })
            },
          })
        }
      />
    </>
  )
}
