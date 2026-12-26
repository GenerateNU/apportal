'use client'

import { useCycleTags } from '@/lib/queries/tags'
import type { CycleTag } from '@/lib/api/types'
import { useMemo, useState } from 'react'
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  GripVertical,
  MessageSquare,
  Pencil,
  Users,
  X,
  Lock,
} from 'lucide-react'
import { Tooltip } from '@/components/Tooltip'
import { ReturnerBadge } from '@/components/ReturnerBadge'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import type {
  ApplicationSummary,
  InterviewRating,
  PreferenceListComment,
  PreferenceListDetail,
} from '@/lib/api/types'
import { RATING_LABEL } from '@/lib/interview-ratings'
import {
  useCreatePreferenceListComment,
  useDeletePreferenceListEntry,
  useReorderPreferenceListEntries,
  useUpdatePreferenceListComment,
  useUpsertPreferenceListEntry,
  useOtherTeamsHidden,
} from '@/lib/queries/preference-lists'
import { useRoleLookup } from '@/lib/queries/roles'
import { useToast } from '@/components/ui/toast'
import { apiErrorDetail } from '@/lib/api/client'
import { ApplicantExplorer } from './ApplicantExplorer'
import { ApplicantModal } from './ApplicantModal'
import { OurListPopover } from './OurListPopover'
import { TagPill } from '@/components/ui/tag-select'
import { UnderlineTabs } from '@/components/ui/underline-tabs'
import { ListActionChip, type ListAction } from '../../components/AddToMyList'
import { CommentThread } from './CommentThread'
import { deadlinePassed } from './deadline'
import { PlacementsBlock, type TeamPlacements } from './PlacementsBlock'

const RATING_CHIP: Record<InterviewRating, string> = {
  must_hire: 'bg-green-50 text-green-700',
  great: 'bg-green-50 text-green-700',
  good: 'bg-gray-100 text-ink',
  neutral: 'bg-gray-100 text-text-muted',
  do_not_hire: 'bg-red-50 text-red-700',
}

export function RatingChip({ rating }: { rating?: InterviewRating }) {
  if (!rating) {
    return (
      <Badge size="sm" className="text-text-subtle bg-transparent px-0">
        Not rated
      </Badge>
    )
  }
  return (
    <Badge size="sm" className={RATING_CHIP[rating]}>
      {RATING_LABEL[rating]}
    </Badge>
  )
}

const NO_TAGS: CycleTag[] = []

type RankedEntry = {
  id: string
  application_id: string
  full_name: string
  reasoning?: string
  returner: boolean
  role_returner?: boolean
  returner_kind?: string | null
}

export function LeadTeamTab({
  list,
  role,
  roleIds,
  pool,
  groups,
  ratings,
  closesAtByRole,
  frozenByRole,
  currentUserNuid,
  placements = [],
}: {
  list: PreferenceListDetail
  role: string
  roleIds: string[]
  pool: ApplicationSummary[]
  groups: PreferenceListDetail[]
  ratings: Record<string, InterviewRating | undefined>
  closesAtByRole: Record<string, string | undefined>
  frozenByRole: Record<string, string | undefined>
  currentUserNuid?: string
  placements?: TeamPlacements[]
}) {
  const { roleLabel } = useRoleLookup()
  const { data: cycleTags = [] } = useCycleTags(list.cycle_id)
  const tagsByApp = useMemo(
    () =>
      new Map(
        pool.map((a) => {
          const ids = new Set(a.tag_ids ?? [])
          return [a.id, cycleTags.filter((t) => ids.has(t.id))]
        })
      ),
    [pool, cycleTags]
  )
  const tagsFor = (applicationId: string) =>
    tagsByApp.get(applicationId) ?? NO_TAGS
  const upsertEntry = useUpsertPreferenceListEntry()
  const deleteEntry = useDeletePreferenceListEntry()
  const reorderEntries = useReorderPreferenceListEntries()
  const createComment = useCreatePreferenceListComment()
  const updateComment = useUpdatePreferenceListComment()

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const teamsHidden = useOtherTeamsHidden(list.cycle_id)
  const toast = useToast()
  const [tab, setTab] = useState<'list' | 'explore'>(() =>
    list.entries.some((e) => e.role_id === role) ? 'list' : 'explore'
  )
  const [opened, setOpened] = useState<{ id: string; ids: string[] } | null>(
    null
  )
  const lockReason = (r: string) =>
    frozenByRole[r]
      ? `${frozenByRole[r]} has started`
      : deadlinePassed(closesAtByRole[r])
        ? 'deadline passed'
        : undefined
  const roleLocked = !!lockReason(role)
  const groupLocked = roleIds.length > 0 && roleIds.every((r) => lockReason(r))
  const locked = roleLocked
  const onError = (err: unknown) => {
    toast(apiErrorDetail(err) ?? 'That change could not be saved.', {
      variant: 'error',
    })
  }

  const entries: RankedEntry[] = useMemo(
    () => list.entries.filter((e) => e.role_id === role),
    [list.entries, role]
  )
  const alsoOn = useMemo(() => {
    const out = new Map<string, { team: string; rank: number }[]>()
    for (const g of groups) {
      if (g.id === list.id) continue
      ;(g.entries ?? [])
        .filter((e) => e.role_id === role)
        .sort((a, b) => a.rank - b.rank)
        .forEach((e, i) => {
          const teams = out.get(e.application_id)
          const entry = { team: g.name, rank: i + 1 }
          if (teams) teams.push(entry)
          else out.set(e.application_id, [entry])
        })
    }
    return out
  }, [groups, list.id, role])

  function add(applicationId: string) {
    upsertEntry.mutate({ listId: list.id, applicationId }, { onError })
  }

  function remove(applicationId: string) {
    deleteEntry.mutate({ listId: list.id, applicationId }, { onError })
  }

  const rankOf = (id: string) => {
    const i = entries.findIndex((e) => e.application_id === id)
    return i === -1 ? undefined : i + 1
  }
  const openedPerson = opened
    ? (pool.find((a) => a.id === opened.id) ??
      entries.find((e) => e.application_id === opened.id))
    : undefined
  const pendingId = [upsertEntry, deleteEntry].find((m) => m.isPending)
    ?.variables?.applicationId
  const listAction: ListAction = {
    listId: list.id,
    render: (applicationId, variant) => (
      <ListActionChip
        variant={variant}
        rank={rankOf(applicationId)}
        listName={list.name}
        locked={locked}
        pending={pendingId === applicationId}
        onAdd={() => add(applicationId)}
        onRemove={() => remove(applicationId)}
      />
    ),
  }

  function saveReasoning(applicationId: string, reasoning: string) {
    upsertEntry.mutate(
      { listId: list.id, applicationId, reasoning },
      { onError }
    )
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    const ids = entries.map((e) => e.application_id)
    const from = ids.indexOf(String(active.id))
    const to = ids.indexOf(String(over.id))
    if (from === -1 || to === -1) return
    const next = [...ids]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    reorderEntries.mutate(
      { listId: list.id, applicationIds: next },
      { onError }
    )
  }

  const ourList = (
    <OurListPopover
      entries={entries}
      ratings={ratings}
      locked={locked}
      onOpen={(id, ids) => setOpened({ id, ids })}
      currentId={opened?.id}
      onRemove={remove}
      onDragEnd={handleDragEnd}
    />
  )

  return (
    <div className="flex flex-col gap-6">
      {placements.length > 0 && <PlacementsBlock placements={placements} />}
      <div className="flex flex-col gap-4">
        <UnderlineTabs
          className="border-b border-gray-200"
          tabs={[
            { id: 'list', label: 'Our list', count: entries.length },
            { id: 'explore', label: 'Explore applicants' },
          ]}
          value={tab}
          onChange={setTab}
        />
        {tab === 'explore' ? (
          <ApplicantExplorer
            cycleId={list.cycle_id}
            roleId={role}
            teamIds={[
              list.id,
              ...groups.filter((g) => g.id !== list.id).map((g) => g.id),
            ]}
            ranks={new Map(entries.map((e, i) => [e.application_id, i + 1]))}
            tagsFor={tagsFor}
            teamsHidden={teamsHidden}
            listAction={listAction}
            onOpen={(id, ids) => setOpened({ id, ids })}
          />
        ) : (
          <section className="flex max-w-3xl min-w-0 flex-col gap-3">
            {locked && !groupLocked && (
              <p className="text-text-muted flex items-center gap-1.5 text-xs">
                <Lock size={12} />
                {roleLabel(role)}: {lockReason(role)}
              </p>
            )}
            {entries.length === 0 ? (
              <EmptyState
                size="sm"
                title={
                  locked
                    ? 'Nobody was ranked before the deadline.'
                    : 'Add applicants from Explore applicants to start ranking.'
                }
              />
            ) : (
              <DndContext
                id="leadteamtab-672"
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
              >
                <SortableContext
                  items={entries.map((e) => e.application_id)}
                  strategy={verticalListSortingStrategy}
                >
                  <ol className="border border-gray-200 bg-white">
                    {entries.map((entry, i) => (
                      <RankRow
                        key={entry.id}
                        entry={entry}
                        index={i}
                        locked={locked}
                        rating={ratings[entry.application_id]}
                        tags={tagsFor(entry.application_id)}
                        alsoOn={alsoOn.get(entry.application_id) ?? []}
                        comments={list.comments.filter(
                          (c) => c.application_id === entry.application_id
                        )}
                        currentUserNuid={currentUserNuid}
                        onOpen={() =>
                          setOpened({
                            id: entry.application_id,
                            ids: entries.map((e) => e.application_id),
                          })
                        }
                        onRemove={() => remove(entry.application_id)}
                        onSaveReasoning={(r) =>
                          saveReasoning(entry.application_id, r)
                        }
                        onAddComment={(body) =>
                          createComment.mutate({
                            listId: list.id,
                            applicationId: entry.application_id,
                            body,
                          })
                        }
                        onEditComment={(commentId, body) =>
                          updateComment.mutate({
                            listId: list.id,
                            commentId,
                            body,
                          })
                        }
                        isAddingComment={createComment.isPending}
                        isEditingComment={updateComment.isPending}
                      />
                    ))}
                  </ol>
                </SortableContext>
              </DndContext>
            )}
          </section>
        )}
      </div>

      {opened && (
        <ApplicantModal
          applicationId={opened.id}
          ids={opened.ids}
          name={openedPerson?.full_name ?? ''}
          returner={!!openedPerson?.returner}
          returnerKind={openedPerson?.returner_kind}
          pool={pool}
          rating={ratings[opened.id]}
          rank={rankOf(opened.id)}
          locked={locked}
          pending={pendingId === opened.id}
          onNavigate={(id) => setOpened({ ...opened, id })}
          onAdd={() => add(opened.id)}
          onRemove={() => remove(opened.id)}
          listSlot={ourList}
          onClose={() => setOpened(null)}
        />
      )}
    </div>
  )
}

function RankRow({
  entry,
  index,
  locked,
  rating,
  tags,
  alsoOn,
  comments,
  currentUserNuid,
  onOpen,
  onRemove,
  onSaveReasoning,
  onAddComment,
  onEditComment,
  isAddingComment,
  isEditingComment,
}: {
  entry: RankedEntry
  index: number
  locked: boolean
  rating?: InterviewRating
  tags: CycleTag[]
  alsoOn: { team: string; rank: number }[]
  comments?: PreferenceListComment[]
  currentUserNuid?: string
  onOpen: () => void
  onRemove: () => void
  onSaveReasoning: (reasoning: string) => void
  onAddComment: (body: string) => void
  onEditComment: (commentId: string, body: string) => void
  isAddingComment: boolean
  isEditingComment: boolean
}) {
  const [reasoning, setReasoning] = useState(entry.reasoning ?? '')
  const [editing, setEditing] = useState(false)
  const [prevReasoning, setPrevReasoning] = useState(entry.reasoning)
  if (entry.reasoning !== prevReasoning) {
    setPrevReasoning(entry.reasoning)
    if (!editing) setReasoning(entry.reasoning ?? '')
  }
  const [threadOpen, setThreadOpen] = useState(false)

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: entry.application_id, disabled: locked })

  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
      }}
      className="group/row bg-white not-first:border-t not-first:border-gray-100"
    >
      <div className="flex min-w-0 items-center gap-3 px-3 py-2.5">
        {!locked && (
          <button
            type="button"
            aria-label={`Reorder ${entry.full_name}`}
            className="text-text-subtle hover:text-ink -ml-1.5 cursor-grab touch-none p-0.5 active:cursor-grabbing"
            {...attributes}
            {...listeners}
          >
            <GripVertical size={14} />
          </button>
        )}
        <span className="font-display text-ink w-6 shrink-0 text-center text-sm font-bold tabular-nums">
          {index + 1}
        </span>
        <button
          type="button"
          onClick={onOpen}
          className="text-ink min-w-0 truncate text-left text-sm font-semibold underline-offset-2 hover:underline"
        >
          {entry.full_name}
        </button>
        {entry.returner && (
          <ReturnerBadge
            kind={entry.returner_kind}
            sameRole={entry.role_returner}
          />
        )}
        {tags.length > 0 && (
          <span className="hidden min-w-0 items-center gap-1 overflow-hidden sm:flex">
            {tags.map((t) => (
              <TagPill key={t.id} tag={t} />
            ))}
          </span>
        )}
        <span className="flex-1" />
        {alsoOn.length > 0 && (
          <Tooltip
            side="bottom"
            label={alsoOn.map((o) => `${o.team} #${o.rank}`).join(', ')}
          >
            <Badge size="sm" className="text-text-muted shrink-0 bg-gray-100">
              <Users size={11} />
              {alsoOn.length}
            </Badge>
          </Tooltip>
        )}
        <span className="flex w-24 shrink-0 justify-end">
          <RatingChip rating={rating} />
        </span>
        <div className="flex w-20 shrink-0 items-center justify-end">
          {!locked && !reasoning && !editing && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              aria-label={`Add a reason for ${entry.full_name}`}
              title="Add a reason"
              className="text-text-subtle hover:text-ink p-1 opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100"
            >
              <Pencil size={14} />
            </button>
          )}
          {comments && (
            <button
              type="button"
              onClick={() => setThreadOpen((v) => !v)}
              aria-expanded={threadOpen}
              aria-label={
                comments.length === 0
                  ? 'Comment'
                  : `${comments.length} comment${comments.length === 1 ? '' : 's'}`
              }
              title="Comments"
              className={cn(
                'inline-flex items-center gap-1 p-1 text-xs tabular-nums transition-colors',
                threadOpen || comments.length > 0
                  ? 'text-ink'
                  : 'text-text-subtle hover:text-ink opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100'
              )}
            >
              <MessageSquare size={14} />
              {comments.length > 0 && comments.length}
            </button>
          )}
          {!locked && (
            <button
              type="button"
              onClick={onRemove}
              aria-label={`Remove ${entry.full_name}`}
              className="text-text-subtle p-1 opacity-0 group-hover/row:opacity-100 hover:text-red-700 focus-visible:opacity-100"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>
      {(editing || reasoning) && (
        <div className="-mt-1.5 pr-3 pb-2.5 pl-[3.75rem] text-sm">
          {editing ? (
            <textarea
              autoFocus
              rows={2}
              value={reasoning}
              onChange={(e) => setReasoning(e.target.value)}
              onBlur={() => {
                setEditing(false)
                if (reasoning !== (entry.reasoning ?? '')) {
                  onSaveReasoning(reasoning)
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  e.currentTarget.blur()
                }
                if (e.key === 'Escape') {
                  setReasoning(entry.reasoning ?? '')
                  setEditing(false)
                }
              }}
              placeholder="Why are they at this spot?"
              aria-label={`Why ${entry.full_name} is ranked here`}
              className="text-ink placeholder:text-text-subtle focus:border-ink w-full resize-none border border-gray-200 bg-white px-2 py-1.5 text-sm outline-none"
            />
          ) : (
            <button
              type="button"
              disabled={locked}
              onClick={() => setEditing(true)}
              title={locked ? undefined : 'Edit reason'}
              className="text-text-muted enabled:hover:text-ink w-full text-left text-xs wrap-anywhere"
            >
              {reasoning}
            </button>
          )}
        </div>
      )}
      {comments && threadOpen && (
        <div className="border-t border-gray-200 px-3 py-3 sm:pl-11">
          <CommentThread
            comments={comments}
            currentUserNuid={currentUserNuid}
            onAdd={onAddComment}
            onEdit={onEditComment}
            isAdding={isAddingComment}
            isEditing={isEditingComment}
            placeholder="Add a comment on this applicant…"
          />
        </div>
      )}
    </li>
  )
}
