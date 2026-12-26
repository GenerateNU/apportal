'use client'

import { useIsChief } from '@/lib/queries/cycle-staff'
import { useState } from 'react'
import {
  CheckCircle2,
  Eye,
  ListOrdered,
  ListRestart,
  Loader2,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { NextStepBar } from '@/components/ui/next-step-bar'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { ArrowRight } from 'lucide-react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '@/lib/queries/keys'
import {
  released,
  releaseBlocked,
  useWorkflow,
  useWorkflowMutations,
} from '@/lib/queries/workflow'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { LoadingText } from '@/components/ui/loading-text'
import { PageHeader } from '@/components/ui/page-header'
import { PersonCell } from '@/components/ui/person-cell'
import { SectionLabel } from '@/components/ui/section-label'
import { SegmentedTabs } from '@/components/ui/segmented-tabs'
import { APIError } from '@/lib/api/client'
import { useApplications } from '@/lib/queries/applications'
import { useCycleScope } from '@/hooks/useCycleScope'
import {
  useDeleteDraft,
  useDraftBoard,
  useDraftBoards,
  useDraftedApplications,
  useMakeDraftPick,
  useOpenDraft,
  useRemoveDraftPick,
  useReplaceDraftPick,
  useFinishDraft,
  useResetDraft,
  useSetDraftMaxPicks,
  useSetDraftTeamMaxPicks,
  useSetDraftTeams,
  useUpdateDraft,
} from '@/lib/queries/drafts'
import {
  usePreferenceList,
  usePreferenceLists,
} from '@/lib/queries/preference-lists'
import { useCycleRolePicker } from '@/hooks/useRoleSelection'
import { DRAFT_STATUS_BADGE, DRAFT_STATUS_LABEL } from './constants'
import { DraftBoardGrid } from './DraftBoardGrid'
import { DraftModeChoice, type DraftMode } from './DraftModeChoice'
import { DraftSetup } from './DraftSetup'
import { OnTheClockPanel } from './OnTheClockPanel'
import { ReorderTeamsDialog } from './ReorderTeamsDialog'
import { useCycleHref } from '@/hooks/useCycleHref'
import { useDraftRealtime } from '@/lib/realtime/useDraftRealtime'
import { LiveIndicator } from '@/components/LiveIndicator'
import { UnderlineTabs } from '@/components/ui/underline-tabs'
import { PlacementsNote } from './PlacementsNote'

export function DraftClient() {
  const toCycle = useCycleHref()
  const isChief = useIsChief()

  const { cycleId } = useCycleScope(isChief ? 'chief' : 'lead')
  // Separate boards per role, switched here — engineers and designers draft
  // independently, the same way their preference ranks are scoped.
  const { role, setRole, roleIds, roleLabel } = useCycleRolePicker(cycleId)

  const {
    data: board,
    isLoading,
    isError,
  } = useDraftBoard(cycleId, role, { poll: true })
  const realtime = useDraftRealtime(cycleId)
  const allPositions = !!board && !board.role_id
  const { data: openBoards } = useDraftBoards(cycleId, roleIds)
  const cycleBoards = [
    ...new Map(Object.values(openBoards ?? {}).map((b) => [b.id, b])).values(),
  ]
  const multiPosition = roleIds.length > 1
  const mode: DraftMode | null =
    cycleBoards.length === 0
      ? null
      : cycleBoards.some((b) => !b.role_id)
        ? 'together'
        : 'separate'
  const choosing =
    isChief && multiPosition && !!openBoards && cycleBoards.length === 0
  const picking = cycleBoards.some((b) => b.picks.length > 0)
  const boardLabel = allPositions ? 'All positions' : roleLabel(role)
  const { data: groups = [] } = usePreferenceLists(cycleId)
  const { data: takenByApplicationId = {} } = useDraftedApplications(cycleId, {
    poll: true,
  })
  // Only the operator picks, and the pool exists solely to pick from — so a
  // roomful of leads watching a polling board doesn't each fetch it.
  const { data: pool = [], isLoading: poolLoading } = useApplications(
    cycleId
      ? { cycle_id: cycleId, ...(!allPositions && { role_id: role }) }
      : undefined,
    undefined,
    { enabled: !!cycleId && !!role && !!board && isChief }
  )

  // The on-the-clock team's own ranking, so the operator can pick straight
  // down it. One fetch, and it shares a cache key with the list's own page.
  const onTheClockTeam = board?.teams.find(
    (t) => t.id === board.on_the_clock_team_id
  )
  const { data: teamList, isLoading: teamListLoading } = usePreferenceList(
    onTheClockTeam?.preference_list_id ?? ''
  )

  const openDraft = useOpenDraft()
  const updateDraft = useUpdateDraft()
  const setTeams = useSetDraftTeams()
  const setLimit = useSetDraftTeamMaxPicks()
  const setAllLimits = useSetDraftMaxPicks()
  const [opening, setOpening] = useState<DraftMode | null>(null)
  const [switchTo, setSwitchTo] = useState<DraftMode | null>(null)
  const makePick = useMakeDraftPick()
  const removePick = useRemoveDraftPick()
  const replacePick = useReplaceDraftPick()
  const resetDraft = useResetDraft()
  const finishDraft = useFinishDraft()
  const router = useRouter()
  const [finishing, setFinishing] = useState(false)
  const [ending, setEnding] = useState(false)
  // Which filled slot is being reassigned; null while that dialog is closed.
  const [changingSlot, setChangingSlot] = useState<number | null>(null)
  const [changeQuery, setChangeQuery] = useState('')
  const deleteDraft = useDeleteDraft()
  // Which teardown is being confirmed; null while the dialog is closed.
  const [confirming, setConfirming] = useState<'reset' | 'delete' | null>(null)
  const [reordering, setReordering] = useState(false)
  const [reorderError, setReorderError] = useState('')

  // Setup-screen state. Seeded from the board once, then owned here so
  // reordering doesn't fight the 8s poll.
  const [order, setOrder] = useState<string[] | null>(null)
  const [removingPick, setRemovingPick] = useState<number | null>(null)
  const [pickError, setPickError] = useState('')

  const draftScope = { cycleId, roleId: role, draftId: board?.id ?? '' }
  const undrafted = pool.filter((a) => a.stage === 'selection').length
  const finalized =
    !!board && board.status === 'complete' && !poolLoading && undrafted === 0
  const queryClient = useQueryClient()
  const { data: workflow } = useWorkflow(cycleId)
  const workflowMutations = useWorkflowMutations(cycleId)
  const feedbackBlocked =
    roleIds
      .map((r) => releaseBlocked(workflow, 'feedback', r))
      .find((reason) => !!reason) ?? null
  const feedbackOpen = roleIds.some((r) => released(workflow, 'feedback', r))

  async function openFeedback() {
    for (const roleId of roleIds) {
      await workflowMutations.release.mutateAsync({
        roleId,
        step: 'feedback',
        released: true,
      })
    }
    router.push(toCycle('/cycle/feedback'))
  }
  const effectiveOrder =
    order ?? board?.teams.map((t) => t.preference_list_id) ?? []
  const limits = board?.teams.map((t) => t.max_picks) ?? []
  const sharedLimit =
    limits.length > 0 && limits.every((l) => l != null && l === limits[0])
      ? limits[0]!
      : null
  const hasLimits = limits.length > 0 && limits.every((l) => l != null)

  async function startDraft() {
    if (!board) return
    try {
      await setTeams.mutateAsync({
        ...draftScope,
        preferenceListIds: effectiveOrder,
      })
      if (!hasLimits) {
        await setAllLimits.mutateAsync({
          ...draftScope,
          maxPicks: board.rounds,
        })
      }
      await updateDraft.mutateAsync({ ...draftScope, status: 'active' })
      setOrder(null)
    } catch {}
  }

  function reorderSeats(from: number, to: number) {
    if (from === to || from < 0 || to < 0) return
    const next = [...effectiveOrder]
    if (from >= next.length || to >= next.length) return
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    setOrder(next)
  }

  const changingSlotPick = board?.picks.find(
    (p) => p.pick_number === changingSlot
  )
  // Everyone this board could still take, plus whoever holds the slot now, so
  // the current pick is visible in the list rather than missing from it.
  const changeOptions = pool
    .filter(
      (a) =>
        !takenByApplicationId[a.id] || a.id === changingSlotPick?.application_id
    )
    .filter((a) =>
      changeQuery.trim()
        ? (a.full_name || a.user_nuid)
            .toLowerCase()
            .includes(changeQuery.trim().toLowerCase())
        : true
    )
    .sort((a, b) =>
      (a.full_name || a.user_nuid).localeCompare(b.full_name || b.user_nuid)
    )

  function closeChangeDialog() {
    setChangingSlot(null)
    setChangeQuery('')
    replacePick.reset()
  }

  // The pool row behind an id, so a predicted pick shows the person rather
  // than their id in the beat before the refetch lands.
  function applicantFor(applicationId: string) {
    const a = pool.find((x) => x.id === applicationId)
    if (!a) return undefined
    return {
      fullName: a.full_name || a.user_nuid,
      email: a.email,
      roleId: a.role_id,
    }
  }

  function setTeamLimit(teamId: string, maxPicks: number | null) {
    setLimit.mutate({ ...draftScope, teamId, maxPicks })
  }

  async function openBoardsFor(next: DraftMode) {
    setOpening(next)
    try {
      if (next === 'together') {
        await openDraft.mutateAsync({ cycleId, roleId: role, allRoles: true })
      } else {
        for (const roleId of roleIds) {
          await openDraft.mutateAsync({ cycleId, roleId })
        }
      }
    } finally {
      setOpening(null)
    }
  }

  const defaultOrder = [...groups]
    .sort(
      (a, b) =>
        a.created_at.localeCompare(b.created_at) || a.name.localeCompare(b.name)
    )
    .map((g) => g.id)
    .join(',')
  const setUpByHand = cycleBoards.some(
    (b) =>
      b.rounds !== 1 ||
      b.teams.some((t) => t.max_picks != null) ||
      b.teams.map((t) => t.preference_list_id).join(',') !== defaultOrder
  )

  async function switchMode(next: DraftMode) {
    setSwitchTo(null)
    setOpening(next)
    try {
      for (const b of cycleBoards) {
        await deleteDraft.mutateAsync({
          cycleId,
          roleId: b.role_id ?? role,
          draftId: b.id,
        })
      }
      setOrder(null)
    } catch {
      setOpening(null)
      return
    }
    await openBoardsFor(next)
  }

  function requestSwitch(next: DraftMode) {
    if (next === mode || picking) return
    if (setUpByHand) setSwitchTo(next)
    else switchMode(next)
  }

  function pick(applicationId: string) {
    setPickError('')
    makePick.mutate(
      { ...draftScope, applicationId, applicant: applicantFor(applicationId) },
      {
        onError: () =>
          setPickError(
            'That pick didn’t go through. Someone may have filled the slot first. The board refreshes every few seconds.'
          ),
      }
    )
  }

  const decisionOpenings =
    (workflow?.steps ?? []).find((st) => st.step === 'decisions')?.openings ??
    []

  const feedbackAction = feedbackOpen ? (
    <Button asChild size="lg">
      <Link href={toCycle('/cycle/feedback')}>
        Go to feedback
        <ArrowRight data-icon="inline-end" size={14} />
      </Link>
    </Button>
  ) : (
    isChief && (
      <>
        {feedbackBlocked && (
          <span className="text-text-subtle text-xs">{feedbackBlocked}</span>
        )}
        <Button
          size="lg"
          onClick={openFeedback}
          disabled={!!feedbackBlocked || workflowMutations.release.isPending}
        >
          Open feedback
          <ArrowRight data-icon="inline-end" size={14} />
        </Button>
      </>
    )
  )

  const doneBar = (
    <NextStepBar action={feedbackAction}>
      <CheckCircle2 size={14} className="text-emerald-600" />
      Draft finalized for {allPositions ? 'all positions' : roleLabel(role)}.
    </NextStepBar>
  )

  const header = (
    <>
      <PageHeader
        title={
          <span className="inline-flex items-center gap-3">
            Draft
            {board?.status === 'active' && <LiveIndicator status={realtime} />}
            {board && board.status !== 'setup' && (
              <Badge
                className={cn(
                  'font-sans tracking-normal normal-case',
                  DRAFT_STATUS_BADGE[board.status]
                )}
              >
                {DRAFT_STATUS_LABEL[board.status]}
              </Badge>
            )}
          </span>
        }
        actions={
          <>
            {/* Every control on this page is already chief-gated; this just says
              so up front rather than leaving a lead hunting for the buttons. */}
            {!isChief && (
              <Badge className="text-text-muted">
                <Eye size={12} />
                View only
              </Badge>
            )}
            {isChief && mode && multiPosition && (
              <span
                className="inline-flex items-center gap-2"
                title={picking ? 'Locked once picking starts' : undefined}
              >
                {opening && (
                  <Loader2
                    className="text-text-subtle animate-spin"
                    size={14}
                  />
                )}
                <SegmentedTabs
                  tabs={[
                    { id: 'separate', label: 'Separate boards' },
                    { id: 'together', label: 'One board' },
                  ]}
                  value={opening ?? mode}
                  onChange={requestSwitch}
                  disabled={picking || opening !== null}
                />
              </span>
            )}
          </>
        }
      />
      {mode === 'separate' && multiPosition && (
        <UnderlineTabs
          className="border-b border-gray-200"
          tabs={roleIds.map((r) => {
            const left = decisionOpenings.find(
              (o) => o.role_id === r
            )?.applicant_count
            return {
              id: r,
              label: roleLabel(r),
              suffix:
                left === 0 ? (
                  <CheckCircle2 size={13} className="text-green-600" />
                ) : (
                  left !== undefined && (
                    <span className="text-text-subtle text-xs font-normal tabular-nums">
                      {left} left
                    </span>
                  )
                ),
            }
          })}
          value={role}
          onChange={setRole}
        />
      )}
      <ConfirmDialog
        open={switchTo !== null}
        onOpenChange={(open) => !open && setSwitchTo(null)}
        title={
          switchTo === 'together'
            ? 'Draft positions together?'
            : 'Draft positions separately?'
        }
        description="The board you set up is replaced. Team order and picks per team go back to the defaults."
        confirmLabel="Switch"
        pending={opening !== null}
        onConfirm={() => switchTo && switchMode(switchTo)}
      />
    </>
  )

  if (!cycleId || isLoading) {
    return (
      <>
        {header}
        <LoadingText />
      </>
    )
  }

  const openError = openDraft.isError
    ? openDraft.error instanceof APIError
      ? openDraft.error.message
      : "Couldn't open the board. Try again."
    : undefined

  if (choosing && (isError || !board)) {
    return (
      <>
        {header}
        <DraftModeChoice
          positions={roleIds.map((r) => ({
            roleId: r,
            name: roleLabel(r),
            left: decisionOpenings.find((o) => o.role_id === r)
              ?.applicant_count,
          }))}
          onChoose={openBoardsFor}
          opening={opening}
          error={openError}
        />
      </>
    )
  }

  // A board that hasn't been opened 404s, which is the normal starting state.
  if (isError || !board) {
    return (
      <>
        {header}
        <Card padding="none" className="flex flex-col gap-3 p-5">
          <SectionLabel>{roleLabel(role)} draft</SectionLabel>
          {isChief ? (
            <>
              <p className="text-text-muted text-sm">
                Every team is added when you open the board. Set the order, then
                start.
              </p>
              {openError && (
                <p className="text-destructive text-sm">{openError}</p>
              )}
              <div>
                <Button
                  onClick={() => openDraft.mutate({ cycleId, roleId: role })}
                  disabled={openDraft.isPending}
                >
                  {openDraft.isPending && (
                    <Loader2 className="animate-spin" size={14} />
                  )}
                  Open the board
                </Button>
              </div>
            </>
          ) : (
            <p className="text-text-muted text-sm">
              This draft hasn&apos;t been opened yet.
            </p>
          )}
        </Card>
      </>
    )
  }

  if (board.status === 'setup') {
    return (
      <>
        {header}
        {isChief ? (
          <>
            <DraftSetup
              board={board}
              groups={groups}
              order={effectiveOrder}
              onMove={(index, direction) =>
                reorderSeats(index, index + direction)
              }
              onReorder={reorderSeats}
              onSave={() =>
                setTeams.mutate({
                  ...draftScope,
                  preferenceListIds: effectiveOrder,
                })
              }
              onStart={startDraft}
              saving={setTeams.isPending}
              starting={updateDraft.isPending || setAllLimits.isPending}
              onSetLimit={setTeamLimit}
              onSetAllLimits={(maxPicks) =>
                setAllLimits.mutate({ ...draftScope, maxPicks })
              }
              placementRounds={board.placement_rounds ?? 0}
              startBlocked={
                board.placements_enabled && !board.placements_released_at
                  ? 'Release the placements to the teams first.'
                  : undefined
              }
              placements={
                <PlacementsNote board={board} href={toCycle('/cycle/teams')} />
              }
            />
            {pickError && <p className="text-sm text-red-700">{pickError}</p>}
          </>
        ) : (
          <Card padding="none" className="flex flex-col gap-3 p-5">
            <SectionLabel>Draft order</SectionLabel>
            <p className="text-text-muted text-sm">
              The order is still being set. The board appears here once the
              draft starts.
            </p>
          </Card>
        )}
      </>
    )
  }

  return (
    <>
      {header}

      <div
        className={cn(
          'grid items-start gap-6',
          board.status === 'active' && 'xl:grid-cols-[minmax(0,1fr)_24rem]'
        )}
      >
        <div className="min-w-0">
          <DraftBoardGrid
            board={board}
            canEdit={isChief && !finalized}
            onChangePick={setChangingSlot}
            removingPick={removingPick}
            onRemovePick={(pickNumber) => {
              setRemovingPick(pickNumber)
              removePick.mutate(
                { ...draftScope, pickNumber },
                { onSettled: () => setRemovingPick(null) }
              )
            }}
          />
        </div>
        {board.status === 'active' && (
          <div className="min-w-0 xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] xl:overflow-y-auto">
            <OnTheClockPanel
              board={board}
              teamList={teamList}
              teamListLoading={teamListLoading}
              pool={pool}
              takenByApplicationId={takenByApplicationId}
              canPick={isChief}
              onPick={pick}
              picking={makePick.isPending}
              error={pickError}
            />
          </div>
        )}
      </div>

      {!isChief && finalized && feedbackOpen && doneBar}

      {isChief && (
        <div className="flex flex-wrap items-center gap-2">
          {board.status === 'complete' && finalized ? (
            doneBar
          ) : board.status === 'complete' ? (
            <Button onClick={() => setFinishing(true)}>Finalize</Button>
          ) : (
            <>
              <Button
                onClick={() => setEnding(true)}
                disabled={updateDraft.isPending}
              >
                Finish draft
              </Button>
              {sharedLimit !== null ? (
                <Button
                  variant="outline"
                  onClick={() =>
                    setAllLimits.mutate({
                      ...draftScope,
                      maxPicks: sharedLimit + 1,
                    })
                  }
                  disabled={setAllLimits.isPending}
                >
                  <Plus data-icon="inline-start" size={14} />
                  Add a pick for every team
                </Button>
              ) : (
                !hasLimits && (
                  <Button
                    variant="outline"
                    onClick={() =>
                      updateDraft.mutate({
                        ...draftScope,
                        rounds: board.rounds + 1,
                      })
                    }
                    disabled={updateDraft.isPending}
                  >
                    <Plus data-icon="inline-start" size={14} />
                    Add a round
                  </Button>
                )
              )}
            </>
          )}
          {!finalized && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" aria-label="More actions">
                  <MoreHorizontal size={14} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {board.status === 'active' && (
                  <DropdownMenuItem
                    onSelect={() => {
                      setReorderError('')
                      setReordering(true)
                    }}
                  >
                    <ListOrdered size={14} />
                    Reorder pick order
                  </DropdownMenuItem>
                )}
                {board.status === 'complete' && (
                  <DropdownMenuItem
                    onSelect={() =>
                      updateDraft.mutate({ ...draftScope, status: 'active' })
                    }
                  >
                    <RotateCcw size={14} />
                    Reopen draft
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => setConfirming('reset')}
                >
                  <ListRestart size={14} />
                  Reset picks
                </DropdownMenuItem>
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => setConfirming('delete')}
                >
                  <Trash2 size={14} />
                  Delete board
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      )}

      <ReorderTeamsDialog
        board={board}
        open={reordering}
        onOpenChange={setReordering}
        saving={setTeams.isPending}
        error={reorderError}
        onSave={(preferenceListIds) => {
          setReorderError('')
          setTeams.mutate(
            { ...draftScope, preferenceListIds },
            {
              onSuccess: () => setReordering(false),
              onError: (err) =>
                setReorderError(
                  err instanceof APIError
                    ? err.message
                    : "Couldn't save the new order. Try again."
                ),
            }
          )
        }}
      />

      <Dialog
        open={changingSlot !== null}
        onOpenChange={(open) => !open && closeChangeDialog()}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Change pick #{changingSlot}</DialogTitle>
            <DialogDescription>
              {changingSlotPick
                ? `${changingSlotPick.full_name || changingSlotPick.application_id} goes back to the stage they were in before this pick, and whoever you choose takes the slot. The order and whose turn it is don't change.`
                : 'Choose who takes this slot.'}
            </DialogDescription>
          </DialogHeader>
          {replacePick.isError && (
            <p className="text-destructive text-sm">
              Couldn&apos;t change that pick. They may already be picked in
              another slot.
            </p>
          )}
          {/* Listed inline rather than behind a dropdown: a Popover portals to
              the body, which a modal Dialog makes unclickable — and picking a
              person is the only thing this dialog is for. */}
          <Input
            value={changeQuery}
            onChange={(e) => setChangeQuery(e.target.value)}
            placeholder="Search applicants…"
            aria-label="Search applicants"
            className="h-9"
          />
          <div className="-mx-1 max-h-72 overflow-y-auto px-1">
            {changeOptions.length === 0 ? (
              <p className="text-text-muted py-3 text-sm">
                No applicants match.
              </p>
            ) : (
              <ul className="flex flex-col gap-1">
                {changeOptions.map((a) => {
                  const current = a.id === changingSlotPick?.application_id
                  return (
                    <li key={a.id}>
                      <button
                        type="button"
                        disabled={current || replacePick.isPending}
                        onClick={() => {
                          if (changingSlot === null) return
                          replacePick.mutate(
                            {
                              ...draftScope,
                              pickNumber: changingSlot,
                              applicationId: a.id,
                              applicant: {
                                fullName: a.full_name || a.user_nuid,
                                email: a.email,
                                roleId: a.role_id,
                              },
                            },
                            { onSuccess: closeChangeDialog }
                          )
                        }}
                        className="hover:bg-muted flex w-full items-center px-2 py-2 text-left transition-colors disabled:cursor-default disabled:hover:bg-transparent"
                      >
                        <PersonCell
                          name={a.full_name || a.user_nuid}
                          secondary={a.email}
                          className="flex-1"
                          trailing={
                            current && (
                              <Badge className="text-text-muted ml-auto">
                                Current
                              </Badge>
                            )
                          }
                        />
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeChangeDialog}>
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={ending}
        onOpenChange={setEnding}
        title={`Finish the ${boardLabel} draft?`}
        description="Picking stops for every team. You can still finalize afterwards to accept the drafted applicants."
        confirmLabel="Finish draft"
        pending={updateDraft.isPending}
        onConfirm={() =>
          updateDraft.mutate(
            { ...draftScope, status: 'complete' },
            { onSuccess: () => setEnding(false) }
          )
        }
      />

      <ConfirmDialog
        open={finishing}
        onOpenChange={setFinishing}
        title={`Finalize ${boardLabel}?`}
        description={
          undrafted > 0
            ? `Drafted applicants will be marked as accepted. ${undrafted} not drafted will be rejected.`
            : 'Drafted applicants will be marked as accepted.'
        }
        confirmLabel="Finalize"
        pending={finishDraft.isPending}
        onConfirm={() =>
          finishDraft.mutate(draftScope, {
            onSuccess: () => {
              setFinishing(false)
              queryClient.invalidateQueries({
                queryKey: queryKeys.workflow.all,
              })
            },
          })
        }
      />

      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={confirming === 'delete' ? 'Delete this board?' : 'Reset picks?'}
        description={
          confirming === 'delete'
            ? `Removes the board, its order, and all ${board.picks.length} picks. Every applicant it claimed goes back to the stage they were in before their pick.`
            : `Clears all ${board.picks.length} picks and returns the board to setup, putting each applicant back in the stage they were in before their pick. The draft order is kept.`
        }
        confirmLabel={confirming === 'delete' ? 'Delete board' : 'Reset picks'}
        pending={resetDraft.isPending || deleteDraft.isPending}
        onConfirm={() => {
          const mutation = confirming === 'delete' ? deleteDraft : resetDraft
          mutation.mutate(draftScope, {
            onSuccess: () => {
              // Both land back on an editable order, so the locally held
              // setup state has to re-seed from the server.
              setOrder(null)
              setConfirming(null)
            },
          })
        }}
      />
    </>
  )
}
