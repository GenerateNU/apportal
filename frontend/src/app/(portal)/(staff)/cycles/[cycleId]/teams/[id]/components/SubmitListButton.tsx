'use client'

import { useState } from 'react'
import { Lock, Send, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import type { PreferenceListDetail } from '@/lib/api/types'
import { useUpdatePreferenceList } from '@/lib/queries/preference-lists'
import { useRoleLookup } from '@/lib/queries/roles'
import { cn } from '@/lib/utils'

export function SubmitListButton({
  list,
  roleIds,
  lockedReason,
}: {
  list: PreferenceListDetail
  roleIds: string[]
  lockedReason?: string
}) {
  const { roleLabel } = useRoleLookup()
  const updateList = useUpdatePreferenceList()
  const submitted = list.status === 'submitted'
  const [confirming, setConfirming] = useState(false)
  function setStatus(status: 'draft' | 'submitted') {
    updateList.mutate(
      { id: list.id, cycleId: list.cycle_id, body: { status } },
      { onSuccess: () => setConfirming(false) }
    )
  }
  const countsByRole = roleIds.map((r) => ({
    id: r,
    label: roleLabel(r),
    count: list.entries.filter((e) => e.role_id === r).length,
  }))
  const emptyRoles = countsByRole.filter((r) => r.count === 0)

  if (lockedReason) {
    return (
      <span className="text-text-muted flex items-center gap-1.5 text-sm">
        <Lock size={14} />
        Locked, {lockedReason}
      </span>
    )
  }

  return (
    <>
      <Button
        variant={submitted ? 'outline' : 'default'}
        disabled={updateList.isPending}
        onClick={() => (submitted ? setStatus('draft') : setConfirming(true))}
      >
        {submitted ? (
          <>
            <Undo2 data-icon="inline-start" /> Back to draft
          </>
        ) : (
          <>
            <Send data-icon="inline-start" /> Submit team list
          </>
        )}
      </Button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Submit ${list.name}'s list?`}
        description="Chiefs will use this ranking in the draft. You can move it back to draft until the deadline."
        confirmLabel="Submit team list"
        confirmVariant="default"
        pending={updateList.isPending}
        onConfirm={() => setStatus('submitted')}
      >
        <ul className="border border-gray-200 text-sm">
          {countsByRole.map((r) => (
            <li
              key={r.id}
              className="flex items-center justify-between px-3 py-2 not-first:border-t not-first:border-gray-200"
            >
              <span className="text-ink">{r.label}</span>
              <span
                className={cn(
                  'tabular-nums',
                  r.count === 0 ? 'font-medium text-red-700' : 'text-text-muted'
                )}
              >
                {r.count === 0 ? 'No one ranked' : `${r.count} ranked`}
              </span>
            </li>
          ))}
        </ul>
        {emptyRoles.length > 0 && (
          <p className="text-sm text-red-700">
            {emptyRoles.map((r) => r.label).join(' and ')}{' '}
            {emptyRoles.length === 1 ? 'has' : 'have'} no one ranked yet.
          </p>
        )}
      </ConfirmDialog>
    </>
  )
}
