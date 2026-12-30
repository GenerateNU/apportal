'use client'

import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useToast } from '@/components/ui/toast'
import { OverrideDeclined, apiErrorDetail } from '@/lib/api/client'
import type { ApplicationStage } from '@/lib/api/types'
import { useSetApplicationStage } from '@/lib/queries/decisions'
import { ORDERED_STAGES, stageBadge, stageLabel } from './constants'

// Accepted belongs to the draft, so it's neither offered nor left from here.
const SETTABLE = ORDERED_STAGES.filter((s) => s !== 'accepted')

const NOTE: Partial<Record<ApplicationStage, string>> = {
  rejected:
    'Their rejection letter waits on the Feedback page; nothing is sent.',
  withdrawn:
    "Anyone who hasn't finished reviewing or interviewing them is unassigned.",
}

export function StageSelect({
  applicationId,
  cycleId,
  name,
  stage,
}: {
  applicationId: string
  cycleId: string
  name?: string
  stage: ApplicationStage
}) {
  const setStage = useSetApplicationStage(cycleId)
  const toast = useToast()
  const [target, setTarget] = useState<ApplicationStage | null>(null)
  const badge = <Badge className={stageBadge[stage]}>{stageLabel[stage]}</Badge>
  if (stage === 'draft' || stage === 'accepted') return badge

  async function run() {
    if (!target) return
    try {
      await setStage.mutateAsync({ applicationId, stage: target })
      toast(`Moved to ${stageLabel[target]}`)
      setTarget(null)
    } catch (err) {
      if (!(err instanceof OverrideDeclined))
        toast(apiErrorDetail(err), { variant: 'error' })
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          className="flex items-center gap-0.5 rounded-sm"
          aria-label="Change stage"
        >
          {badge}
          <ChevronDown className="text-text-muted size-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuLabel>Move to stage</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuRadioGroup
            value={stage}
            onValueChange={(v) => {
              if (v !== stage) setTarget(v as ApplicationStage)
            }}
          >
            {SETTABLE.map((s) => (
              <DropdownMenuRadioItem key={s} value={s}>
                {stageLabel[s]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(o) => !o && setTarget(null)}
        title={`Move ${name ?? 'this applicant'} to ${target ? stageLabel[target] : ''}?`}
        description={
          (target && NOTE[target]) ??
          'Their reviews, interviews, and assignments stay as they are.'
        }
        confirmLabel="Move"
        confirmVariant={
          target === 'rejected' || target === 'withdrawn'
            ? 'destructive'
            : 'default'
        }
        pending={setStage.isPending}
        onConfirm={run}
      />
    </>
  )
}
