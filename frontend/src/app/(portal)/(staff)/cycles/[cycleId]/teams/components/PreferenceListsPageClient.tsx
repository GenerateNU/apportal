'use client'

import { EmptyState } from '@/components/ui/empty-state'
import { CARD_GRID, SECTION } from '@/components/ui/page-shell'
import { Subheading } from '@/components/ui/subheading'
import { PageHeader } from '@/components/ui/page-header'
import { Tooltip } from '@/components/Tooltip'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCycleScope } from '@/hooks/useCycleScope'
import { useWorkflow } from '@/lib/queries/workflow'
import { ArrowRight, Plus, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { DeadlinePicker } from '@/components/ui/deadline-picker'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { TeamCard } from './TeamCard'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import {
  useCreatePreferenceList,
  usePreferenceListDeadlines,
  usePreferenceLists,
  useSetPreferenceListDeadline,
} from '@/lib/queries/preference-lists'
import { useCycleRoles, useRoleLookup } from '@/lib/queries/roles'
import { useCycleHref } from '@/hooks/useCycleHref'
import { PlacementRow } from './PlacementSection'
import { TABLE_FRAME, TABLE_HEAD } from '@/components/ui/table-styles'
import { deadlinePassed } from '../[id]/components/deadline'
import { cn } from '@/lib/utils'

export function PreferenceListsPageClient({ isChief }: { isChief: boolean }) {
  const toCycle = useCycleHref()
  const { cycleId } = useCycleScope(isChief ? 'chief' : 'lead')

  const { roleIds, roleLabel } = useCycleRoles(cycleId)
  const closesAtByRole = usePreferenceListDeadlines(cycleId, roleIds)
  const closedRoles = roleIds.filter((r) => deadlinePassed(closesAtByRole[r]))
  const [dialogOpen, setDialogOpen] = useState(false)
  const { data: lists = [] } = usePreferenceLists(cycleId)

  const submitted = lists.filter((l) => l.status === 'submitted').length
  const allSubmitted = lists.length > 0 && submitted === lists.length
  const { data: workflow } = useWorkflow(cycleId)
  const draftPage = (workflow?.phases ?? [])
    .flatMap((p) => p.pages ?? [])
    .find((p) => p.page === 'draft')
  const draftLocked = !draftPage || !!draftPage.locked_reason
  const [closing, setClosing] = useState(false)
  const closeLists = useSetPreferenceListDeadline()
  const router = useRouter()

  async function closeAndStart() {
    const now = new Date().toISOString()
    await Promise.all(
      roleIds.map((roleId) =>
        closeLists.mutateAsync({ cycleId, roleId, closesAt: now })
      )
    )
    router.push(toCycle('/cycle/draft'))
  }

  return (
    <>
      <PageHeader
        title="Teams & preference lists"
        subtitle="Form teams and have each one rank who they want before the draft."
        actions={
          <>
            {cycleId && isChief && (
              <Button variant="outline" asChild>
                <Link href={toCycle('/cycle/teams/candidates')}>
                  <Users size={14} />
                  Compare candidates
                </Link>
              </Button>
            )}
            {cycleId &&
              isChief &&
              lists.length > 0 &&
              (!draftLocked ? (
                <Button asChild>
                  <Link href={toCycle('/cycle/draft')}>
                    Go to draft
                    <ArrowRight size={14} />
                  </Link>
                </Button>
              ) : (
                <Tooltip
                  side="bottom"
                  disabled={allSubmitted}
                  label={
                    allSubmitted
                      ? undefined
                      : `Waiting on ${lists
                          .filter((l) => l.status !== 'submitted')
                          .map((l) => l.name)
                          .join(', ')}`
                  }
                >
                  <Button
                    disabled={!allSubmitted}
                    onClick={() => setClosing(true)}
                  >
                    Start draft
                    <ArrowRight size={14} />
                  </Button>
                </Tooltip>
              ))}
          </>
        }
      />

      {!cycleId ? (
        <EmptyState title="No cycles yet" />
      ) : (
        <>
          {isChief && lists.length > 0 && (
            <section className={SECTION}>
              <Subheading title="List deadlines" />
              <ListDeadlines cycleId={cycleId} roleIds={roleIds} />
            </section>
          )}
          <section className={SECTION}>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <Subheading title="Teams" />
              <Button variant="outline" onClick={() => setDialogOpen(true)}>
                <Plus data-icon="inline-start" size={14} />
                New team
              </Button>
            </div>
            {lists.length === 0 ? (
              <EmptyState
                title="No teams yet"
                description="Create a team, then open it to add people."
              />
            ) : (
              <div className={CARD_GRID}>
                {lists.map((list) => (
                  <TeamCard key={list.id} list={list} />
                ))}
              </div>
            )}
          </section>
          {isChief && closedRoles.length > 0 && (
            <section className={SECTION}>
              <Subheading
                title="Place top picks"
                hint="Optional. Place a set number of applicants on each team from their lists, break any ties, then release them so every team sees theirs before the draft."
              />
              <div className={TABLE_FRAME}>
                <table className="w-full text-sm">
                  <thead>
                    <tr>
                      <th className={cn(TABLE_HEAD, 'text-left')}>Position</th>
                      <th className={cn(TABLE_HEAD, 'w-28 text-left')}>
                        Placed
                      </th>
                      <th className={cn(TABLE_HEAD, 'w-56')} />
                    </tr>
                  </thead>
                  <tbody>
                    {closedRoles.map((r) => (
                      <PlacementRow
                        key={r}
                        cycleId={cycleId}
                        roleId={r}
                        roleLabel={roleLabel(r)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      <ConfirmDialog
        open={closing}
        onOpenChange={setClosing}
        title="Close lists and start the draft?"
        description="Every team has submitted. This closes preference lists now, so teams can't edit them anymore."
        confirmLabel="Start draft"
        pending={closeLists.isPending}
        onConfirm={closeAndStart}
      />

      <CreateListDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        cycleId={cycleId}
      />
    </>
  )
}

function ListDeadlines({
  cycleId,
  roleIds,
}: {
  cycleId: string
  roleIds: string[]
}) {
  const { roleLabel } = useRoleLookup()
  const deadlines = usePreferenceListDeadlines(cycleId, roleIds)
  const setDeadline = useSetPreferenceListDeadline()

  return (
    <Card padding="none">
      <div className="text-text-subtle border-border flex justify-between border-b px-5 py-2 text-xs font-medium">
        <span>Position</span>
        <span>Deadline</span>
      </div>
      <ul className="divide-border divide-y">
        {roleIds.map((r) => (
          <li
            key={r}
            className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
          >
            <span className="text-ink text-sm font-medium">{roleLabel(r)}</span>
            <div className="flex items-center gap-3">
              {setDeadline.isError && setDeadline.variables?.roleId === r && (
                <span className="text-xs text-red-600">Couldn&apos;t save</span>
              )}
              <DeadlinePicker
                value={deadlines[r]}
                onValueChange={(date) =>
                  setDeadline.mutate({
                    cycleId,
                    roleId: r,
                    closesAt: date.toISOString(),
                  })
                }
              />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function CreateListDialog({
  open,
  onOpenChange,
  cycleId,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  cycleId: string
}) {
  const [name, setName] = useState('')
  const createList = useCreatePreferenceList()

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || !cycleId) return
    createList.mutate(
      { cycleId, name: trimmed },
      {
        onSuccess: () => {
          setName('')
          onOpenChange(false)
        },
      }
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>New team</DialogTitle>
            <DialogDescription>
              Add people to it once it&apos;s created.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="preference-list-name">Team name</Label>
            <Input
              id="preference-list-name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Team Alpha"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={createList.isPending || !name.trim()}
            >
              Create
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
