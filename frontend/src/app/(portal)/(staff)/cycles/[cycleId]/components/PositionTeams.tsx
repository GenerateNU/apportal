'use client'

import { useState } from 'react'
import { ChevronDown, Plus, Trash2, X } from 'lucide-react'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { LoadingText } from '@/components/ui/loading-text'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/components/ui/toast'
import { apiErrorDetail } from '@/lib/api/client'
import { useApplications } from '@/lib/queries/applications'
import { stepConfig, useCycleSteps } from '@/lib/queries/workflow'
import { useCycleStaff } from '@/lib/queries/cycle-staff'
import { useUsers } from '@/lib/queries/users'
import { cn } from '@/lib/utils'
import {
  type OpeningRoute,
  useReviewConflicts,
  useRouting,
  useSetConflict,
  useSetRoute,
  useStaffGroupCandidates,
  useStaffing,
  useStaffingMutations,
} from '@/lib/queries/reviewer-pools'
import { useQuestions } from '@/lib/queries/questions'
import { CHOICE_TYPES } from '@/lib/candidate-views/filters'
import type { Question } from '@/lib/api/types'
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

export type Lead = { nuid: string; name: string }

type Person = { nuid: string; name: string; chief: boolean }

function useTeam(cycleId: string) {
  const { data: candidates = [] } = useStaffGroupCandidates(cycleId)
  const { data: users = [] } = useUsers()
  const { data, isLoading } = useStaffing(cycleId)
  const m = useStaffingMutations(cycleId)
  const toast = useToast()
  const chiefs = new Set(
    candidates.filter((c) => c.role === 'chief').map((c) => c.user_nuid)
  )
  const onStaff = new Set(candidates.map((c) => c.user_nuid))
  const people: Person[] = users.map((u) => ({
    nuid: u.nuid,
    name: u.full_name,
    chief: chiefs.has(u.nuid),
  }))
  const label = (nuid: string) => {
    const p = people.find((x) => x.nuid === nuid)
    return p ? `${p.name}${p.chief ? ' (chief)' : ''}` : nuid
  }
  async function run(p: Promise<unknown>) {
    try {
      await p
      return true
    } catch (err) {
      toast(apiErrorDetail(err), { variant: 'error' })
      return false
    }
  }
  return {
    groups: data?.categories ?? [],
    positions: data?.positions ?? [],
    isLoading,
    people,
    onStaff,
    label,
    m,
    run,
  }
}

export function GroupsGrid({
  cycleId,
  header,
}: {
  cycleId: string
  header: React.ReactNode
}) {
  const { groups, isLoading, people, onStaff, label, m, run } = useTeam(cycleId)
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const personOf = (nuid: string) => people.find((p) => p.nuid === nuid)

  function openDialog(open: boolean) {
    setAdding(open)
    if (!open) setNewName('')
  }

  async function create(e: React.SyntheticEvent) {
    e.preventDefault()
    const name = newName.trim()
    if (!name) return
    if (await run(m.createCategory.mutateAsync(name))) openDialog(false)
  }

  const empty = !isLoading && groups.length === 0

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-4">
        {header}
        {!empty && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="text-text-muted hover:text-ink hover:border-ink flex shrink-0 items-center gap-1 border border-gray-300 bg-white px-2.5 py-1 text-sm font-medium transition-colors"
          >
            <Plus size={14} /> New staff group
          </button>
        )}
      </div>
      {empty && (
        <EmptyState
          size="sm"
          title="No staff groups yet"
          description="Until then, all staff review and interview every opening."
          action={
            <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
              <Plus size={14} /> New staff group
            </Button>
          }
        />
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {isLoading &&
          Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        {groups.map((g) => (
          <div
            key={g.id}
            className="flex flex-col border border-gray-200 bg-white"
          >
            <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-4 py-2.5">
              <span className="text-ink truncate font-semibold">{g.name}</span>
              <span className="flex items-center gap-1">
                <span className="text-text-subtle text-xs tabular-nums">
                  {g.member_nuids.length}
                </span>
                <button
                  type="button"
                  aria-label={`Delete ${g.name}`}
                  onClick={() => run(m.deleteCategory.mutateAsync(g.id))}
                  className="text-text-faint hover:text-ink p-1"
                >
                  <Trash2 size={13} />
                </button>
              </span>
            </div>
            <div className="flex flex-1 flex-col gap-1 px-4 py-2.5">
              {g.member_nuids.map((n) => {
                const p = personOf(n)
                return (
                  <div
                    key={n}
                    className="flex items-center gap-2.5 py-0.5 text-sm"
                  >
                    <span className="text-ink flex size-6 shrink-0 items-center justify-center rounded-full bg-gray-100 text-[10px] font-semibold">
                      {initialsOf(p?.name ?? n)}
                    </span>
                    <span className="text-ink min-w-0 flex-1 truncate">
                      {p?.name ?? n}
                    </span>
                    {p?.chief && (
                      <span className="font-display text-text-subtle text-[10px] tracking-wider uppercase">
                        Chief
                      </span>
                    )}
                    <button
                      type="button"
                      aria-label={`Remove ${label(n)}`}
                      onClick={() =>
                        run(
                          m.updateCategory.mutateAsync({
                            id: g.id,
                            members: g.member_nuids.filter((x) => x !== n),
                          })
                        )
                      }
                      className="text-text-faint hover:text-ink p-0.5"
                    >
                      <X size={13} />
                    </button>
                  </div>
                )
              })}
              <SearchableSelect
                key={g.member_nuids.length}
                variant="link"
                options={people
                  .filter(
                    (p) =>
                      onStaff.has(p.nuid) && !g.member_nuids.includes(p.nuid)
                  )
                  .map((p) => ({ value: p.nuid, label: label(p.nuid) }))}
                onValueChange={(nuid) =>
                  run(
                    m.updateCategory.mutateAsync({
                      id: g.id,
                      members: [...g.member_nuids, nuid],
                    })
                  )
                }
                placeholder="+ Add person"
                searchPlaceholder="Search people"
                emptyText="No one matches"
                className={g.member_nuids.length > 0 ? 'mt-1' : undefined}
                ariaLabel={`Add someone to ${g.name}`}
              />
            </div>
          </div>
        ))}
      </div>
      <Dialog open={adding} onOpenChange={openDialog}>
        <DialogContent>
          <form onSubmit={create} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>New staff group</DialogTitle>
              <DialogDescription>
                Group staff so you can pick who reviews and interviews each
                opening. You can add people once it&apos;s created.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="staff-group-name">Name</Label>
              <Input
                id="staff-group-name"
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Frontend reviewers"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => openDialog(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!newName.trim() || m.createCategory.isPending}
              >
                {m.createCategory.isPending ? 'Creating…' : 'Create group'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  )
}

function initialsOf(name: string) {
  return name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

export function StaffingTable({
  cycleId,
  roles,
}: {
  cycleId: string
  roles: { id: string; name: string }[]
}) {
  const { groups, positions, isLoading, label, m, run } = useTeam(cycleId)
  const { data: routing } = useRouting(cycleId)
  const { data: questions = [] } = useQuestions(cycleId)
  const setRoute = useSetRoute(cycleId)
  const { data: steps = [], isLoading: stepsLoading } = useCycleSteps(cycleId)
  const showReview = !!stepConfig(steps, 'reviews')?.enabled
  const showInterview = !!stepConfig(steps, 'interviews')?.enabled
  const cols = cn(
    'grid gap-3 md:gap-4',
    showReview && showInterview
      ? 'md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1.3fr)]'
      : 'md:grid-cols-[minmax(0,1fr)_minmax(0,2.6fr)]'
  )
  if (isLoading || stepsLoading) return <LoadingText className="px-5 py-4" />
  if (!showReview && !showInterview)
    return (
      <p className="text-text-subtle px-5 py-4 text-sm">
        Reviews and interviews are both switched off in Openings & process.
      </p>
    )
  return (
    <div className="flex flex-col">
      <div
        className={cn(
          cols,
          'font-display text-text-subtle hidden border-b border-gray-100 px-5 py-2 text-[11px] tracking-wider uppercase md:grid'
        )}
      >
        <span>Opening</span>
        {showReview && <span>Reviewed by</span>}
        {showInterview && <span>Interviewed by</span>}
      </div>
      {roles.map((r) => {
        const team = positions.find((p) => p.role_id === r.id)
        if (!team) return null
        const save = (patch: Partial<typeof team>) => {
          const next = { ...team, ...patch }
          return run(
            m.setPosition.mutateAsync({
              roleId: r.id,
              reviewGroups: next.review_groups,
              interviewGroups: next.interview_groups,
            })
          )
        }
        return (
          <div
            key={r.id}
            className="flex flex-col gap-2 border-b border-gray-100 px-5 py-3 last:border-b-0"
          >
            <div className={cols}>
              <span className="text-ink truncate pt-0.5 font-medium">
                {r.name}
              </span>
              {showReview && (
                <GroupPicker
                  groups={groups}
                  picked={team.review_groups}
                  people={team.reviewers.map(label)}
                  onChange={(ids) => save({ review_groups: ids })}
                />
              )}
              {showInterview && (
                <GroupPicker
                  groups={groups}
                  picked={team.interview_groups}
                  people={team.interviewers.map(label)}
                  onChange={(ids) => save({ interview_groups: ids })}
                />
              )}
            </div>
            <RouteEditor
              route={routing?.routes.find((x) => x.roleId === r.id)}
              questions={questions.filter(
                (q) =>
                  (!q.role_id || q.role_id === r.id) &&
                  CHOICE_TYPES.includes(q.question_type)
              )}
              groups={groups}
              onSave={(questionId, options) =>
                run(setRoute.mutateAsync({ roleId: r.id, questionId, options }))
              }
            />
          </div>
        )
      })}
    </div>
  )
}

function GroupPicker({
  groups,
  picked,
  people,
  onChange,
  none = 'Everyone',
  hint = 'No staff group picked means everyone.',
}: {
  groups: { id: string; name: string }[]
  picked: string[]
  people: string[]
  onChange: (ids: string[]) => void
  none?: string
  hint?: string
}) {
  const names = groups.filter((g) => picked.includes(g.id)).map((g) => g.name)
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="hover:border-ink flex w-fit max-w-full items-center gap-2 border border-gray-300 bg-white px-3 py-1.5 text-sm transition-colors"
          >
            <span className="text-ink truncate">
              {names.length ? names.join(', ') : none}
              <span className="text-text-subtle"> · {people.length}</span>
            </span>
            <ChevronDown size={14} className="text-text-subtle shrink-0" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-60 p-1" align="start">
          {groups.length === 0 ? (
            <p className="text-text-subtle px-2 py-1.5 text-sm">
              Make a staff group above first.
            </p>
          ) : (
            groups.map((g) => {
              const on = picked.includes(g.id)
              return (
                <label
                  key={g.id}
                  className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-gray-50"
                >
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() =>
                      onChange(
                        on
                          ? picked.filter((x) => x !== g.id)
                          : [...picked, g.id]
                      )
                    }
                    className="accent-ink h-3.5 w-3.5"
                  />
                  {g.name}
                </label>
              )
            })
          )}
          <div className="mt-1 border-t border-gray-100 pt-1">
            <p className="text-text-subtle px-2 pb-1 text-xs">{hint}</p>
          </div>
        </PopoverContent>
      </Popover>
      <Faces names={people} />
    </div>
  )
}

function RouteEditor({
  route,
  questions,
  groups,
  onSave,
}: {
  route?: OpeningRoute
  questions: Question[]
  groups: { id: string; name: string; member_nuids: string[] }[]
  onSave: (questionId: string, options: OpeningRoute['options']) => unknown
}) {
  const [adding, setAdding] = useState(false)
  if (!route && !adding) {
    if (questions.length === 0) return null
    return (
      <button
        type="button"
        onClick={() => setAdding(true)}
        className="text-text-muted hover:text-ink w-fit text-sm font-medium"
      >
        + Route applicants by an answer
      </button>
    )
  }
  const question = questions.find((q) => q.id === route?.questionId)
  const picked = (option: string) =>
    route?.options.find((o) => o.option === option)?.groupIds ?? []
  const setOption = (option: string, groupIds: string[]) =>
    onSave(route!.questionId, [
      ...(route?.options ?? []).filter((o) => o.option !== option),
      ...(groupIds.length ? [{ option, groupIds }] : []),
    ])
  const peopleIn = (ids: string[]) => [
    ...new Set(
      groups.filter((g) => ids.includes(g.id)).flatMap((g) => g.member_nuids)
    ),
  ]
  return (
    <div className="flex flex-col gap-2 border-l-2 border-gray-200 pl-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-text-subtle">Route by</span>
        <SearchableSelect
          options={questions.map((q) => ({
            value: q.id,
            label: q.question_text,
          }))}
          value={route?.questionId ?? ''}
          onValueChange={(id) => onSave(id, [])}
          placeholder="Pick a question"
          searchPlaceholder="Search questions"
          emptyText="No choice questions"
          className="h-8 w-64"
          ariaLabel="Question to route applicants by"
        />
        <button
          type="button"
          onClick={async () => {
            if (route) await onSave('', [])
            setAdding(false)
          }}
          className="text-text-subtle hover:text-ink text-sm"
        >
          {route ? 'Stop routing' : 'Cancel'}
        </button>
      </div>
      {question && (
        <div className="flex flex-col gap-2">
          {(question.options ?? []).map((option) => (
            <div
              key={option}
              className="grid items-start gap-2 sm:grid-cols-[10rem_minmax(0,1fr)]"
            >
              <span className="text-ink truncate pt-1.5 text-sm">{option}</span>
              <GroupPicker
                groups={groups}
                picked={picked(option)}
                people={peopleIn(picked(option))}
                onChange={(ids) => setOption(option, ids)}
                none="Whole team"
                hint="Applicants who pick this get only the opening's staff in these groups. None picked: the whole team."
              />
            </div>
          ))}
          <p className="text-text-subtle text-xs">
            Each option an applicant picks gets its own reviewers from its
            groups and its own score on the Shortlist. Interviews use the one
            option chosen when they advance. None mapped: the whole team.
          </p>
        </div>
      )}
    </div>
  )
}

function Faces({ names }: { names: string[] }) {
  if (names.length === 0)
    return <span className="text-text-subtle text-xs">Nobody yet</span>
  const shown = names.slice(0, 4)
  return (
    <span title={names.join(', ')} className="flex items-center">
      {shown.map((n, i) => (
        <span
          key={n}
          className={cn(
            'text-ink flex size-6 items-center justify-center rounded-full bg-gray-100 text-[10px] font-semibold ring-2 ring-white',
            i > 0 && '-ml-1.5'
          )}
        >
          {n
            .split(/\s+/)
            .map((w) => w[0])
            .join('')
            .slice(0, 2)
            .toUpperCase()}
        </span>
      ))}
      <span className="text-text-muted ml-1.5 text-xs">
        {names.length > shown.length
          ? `+${names.length - shown.length}`
          : names.length}
      </span>
    </span>
  )
}

export function ConflictsEditor({ cycleId }: { cycleId: string }) {
  const { data: conflicts = [], isLoading } = useReviewConflicts(cycleId)
  const { data: applicants = [] } = useApplications({ cycle_id: cycleId })
  const { data: staff = [] } = useCycleStaff(cycleId)
  const setConflict = useSetConflict(cycleId)
  const toast = useToast()
  const [adding, setAdding] = useState(false)
  const [person, setPerson] = useState('')

  async function save(vars: Parameters<typeof setConflict.mutateAsync>[0]) {
    try {
      await setConflict.mutateAsync(vars)
    } catch (err) {
      toast(apiErrorDetail(err), { variant: 'error' })
    }
  }

  const team = staff.map((m) => ({
    value: m.user_nuid,
    label: `${m.full_name}${m.role === 'chief' ? ' (chief)' : ''}`,
  }))
  const people = [
    ...new Map(applicants.map((a) => [a.user_nuid, a.full_name])).entries(),
  ]

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {isLoading && <Skeleton className="h-7 w-48 rounded-full" />}
      {conflicts.map((c) => (
        <Chip
          key={`${c.lead_nuid}:${c.applicant_nuid}`}
          label={`${c.lead_name} won’t see ${c.applicant_name}`}
          onRemove={() =>
            save({
              lead: c.lead_nuid,
              applicant: c.applicant_nuid,
              remove: true,
            })
          }
        />
      ))}
      {adding ? (
        <>
          <SearchableSelect
            options={team}
            value={person}
            onValueChange={setPerson}
            placeholder="Person"
            searchPlaceholder="Search leads and chiefs"
            emptyText="No one matches"
            className="h-8 w-40"
            ariaLabel="Person with a conflict"
          />
          <span className="text-text-subtle text-sm">
            shouldn&apos;t review
          </span>
          <SearchableSelect
            options={people.map(([nuid, name]) => ({
              value: nuid,
              label: name,
            }))}
            onValueChange={async (applicant) => {
              if (!person) {
                toast('Pick the person first', { variant: 'error' })
                return
              }
              await save({ lead: person, applicant })
              setPerson('')
              setAdding(false)
            }}
            placeholder="Applicant"
            searchPlaceholder="Search applicants"
            emptyText="No applicants"
            className="h-8 w-40"
            ariaLabel="Applicant they know"
          />
          <button
            type="button"
            onClick={() => {
              setPerson('')
              setAdding(false)
            }}
            className="text-text-subtle hover:text-ink text-sm"
          >
            Cancel
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="text-text-muted hover:text-ink ml-1 text-sm font-medium"
        >
          + Add conflict
        </button>
      )}
    </div>
  )
}

function Chip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="text-ink flex items-center gap-1 rounded-full bg-gray-100 py-0.5 pr-1 pl-2.5 text-sm">
      {label}
      <button
        type="button"
        aria-label={`Remove ${label}`}
        onClick={onRemove}
        className="text-text-subtle hover:text-ink p-1 hover:bg-gray-200"
      >
        <X size={12} />
      </button>
    </span>
  )
}
