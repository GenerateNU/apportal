'use client'

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/components/ui/toast'
import { apiErrorDetail } from '@/lib/api/client'
import { useSetReturner } from '@/lib/queries/applications'
import { RETURNER_KINDS, RETURNER_LABEL, toReturnerKind } from '@/lib/returner'

// Chief sets how this person has been in Generate before; history from earlier cycles still counts.
export function ReturnerPicker({
  applicationId,
  applicantNuid,
  kind,
  derived,
}: {
  applicationId: string
  applicantNuid: string
  kind: string | null | undefined
  derived: boolean
}) {
  const historyOnly = derived && !toReturnerKind(kind)
  const set = useSetReturner(applicationId, applicantNuid)
  const toast = useToast()
  return (
    <Select
      value={toReturnerKind(kind) ?? 'none'}
      disabled={set.isPending}
      onValueChange={(v) =>
        set.mutate(v === 'none' ? null : toReturnerKind(v), {
          onError: (err) =>
            toast(apiErrorDetail(err) || "Couldn't update", {
              variant: 'error',
            }),
        })
      }
    >
      <SelectTrigger
        className="h-7 w-auto gap-1 px-2 text-xs"
        aria-label="Returner kind"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="none">
          {historyOnly ? 'From History' : 'No kind set'}
        </SelectItem>
        {RETURNER_KINDS.map((k) => (
          <SelectItem key={k} value={k}>
            {RETURNER_LABEL[k]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
