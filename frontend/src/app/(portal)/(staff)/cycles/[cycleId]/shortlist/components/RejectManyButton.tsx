'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useToast } from '@/components/ui/toast'
import { apiErrorDetail } from '@/lib/api/client'
import { useRejectApplications } from '@/lib/queries/decisions'

type Row = { id: string; rank: number | null; name: string; picked: boolean }

export function RejectManyButton({
  cycleId,
  rows,
}: {
  cycleId: string
  rows: Row[]
}) {
  const reject = useRejectApplications(cycleId)
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [chosen, setChosen] = useState<Set<string>>(new Set())

  const notPicked = rows.filter((r) => !r.picked).map((r) => r.id)
  const toggle = (id: string) =>
    setChosen((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  async function run() {
    if (chosen.size === 0) return
    try {
      await reject.mutateAsync([...chosen])
      toast(`Rejected ${chosen.size}`)
      setOpen(false)
    } catch (err) {
      toast(apiErrorDetail(err), { variant: 'error' })
    }
  }

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        className="text-red-700 hover:text-red-800"
        disabled={rows.length === 0}
        onClick={() => {
          setChosen(new Set())
          setOpen(true)
        }}
      >
        Reject…
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Reject applicants"
        description="They leave the process now and unfinished reviews are unassigned. Letters wait on the Feedback page; nothing is sent."
        confirmLabel={
          chosen.size ? `Reject ${chosen.size}` : 'Pick who to reject'
        }
        pending={reject.isPending}
        onConfirm={run}
      >
        <div className="flex items-center gap-3 text-sm">
          <button
            type="button"
            className="text-ink underline underline-offset-2"
            onClick={() => setChosen(new Set(notPicked))}
          >
            Select the {notPicked.length} not checked to advance
          </button>
          {chosen.size > 0 && (
            <button
              type="button"
              className="text-text-muted underline underline-offset-2"
              onClick={() => setChosen(new Set())}
            >
              Clear
            </button>
          )}
        </div>
        <div className="flex max-h-80 flex-col overflow-y-auto border border-gray-200">
          {rows.map((r) => (
            <label
              key={r.id}
              className="flex cursor-pointer items-center gap-3 border-b border-gray-100 px-3 py-2 text-sm last:border-0 hover:bg-gray-50"
            >
              <Checkbox
                checked={chosen.has(r.id)}
                onCheckedChange={() => toggle(r.id)}
              />
              <span className="text-text-subtle w-6 tabular-nums">
                {r.rank ?? '—'}
              </span>
              <span className="text-ink flex-1 truncate">{r.name}</span>
              {r.picked && (
                <span className="text-xs text-emerald-700">to advance</span>
              )}
            </label>
          ))}
        </div>
      </ConfirmDialog>
    </>
  )
}
