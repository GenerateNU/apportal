'use client'

import { useState } from 'react'

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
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
import { ArrowDown, ArrowUp, GripVertical, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { SectionLabel } from '@/components/ui/section-label'
import type { DraftBoard, PreferenceListSummary } from '@/lib/api/types'

// The order editor, shown while the draft is still in setup. Seats are
// preference list groups; everything about the board — who picks when, whose
// ranked list is on screen — follows from this order, so it's frozen the
// moment picking starts.
export function DraftSetup({
  board,
  groups,
  order,
  onMove,
  onReorder,
  onSave,
  onStart,
  saving,
  starting,
  onSetLimit,
  onSetAllLimits,
  placements,
  placementRounds = 0,
  startBlocked,
}: {
  board: DraftBoard
  groups: PreferenceListSummary[]
  // Preference list ids, in pick order.
  order: string[]
  onMove: (index: number, direction: -1 | 1) => void
  // Drag drops a seat at an arbitrary index; onMove only ever shifts by one.
  onReorder: (from: number, to: number) => void
  onSave: () => void
  onStart: () => void
  saving: boolean
  starting: boolean
  onSetLimit: (teamId: string, maxPicks: number | null) => void
  onSetAllLimits: (maxPicks: number | null) => void
  placements?: React.ReactNode
  placementRounds?: number
  startBlocked?: string
}) {
  const [sharedText, setSharedText] = useState<string | null>(null)
  const sensors = useSensors(
    // Without a threshold, a tap on the row's buttons starts a drag on touch.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const from = order.indexOf(String(active.id))
    const to = order.indexOf(String(over.id))
    if (from === -1 || to === -1) return
    onReorder(from, to)
  }

  const byId = new Map(groups.map((g) => [g.id, g]))
  const seated = new Map(board.teams.map((t) => [t.preference_list_id, t]))
  const picksOf = (t: { max_picks?: number }) => t.max_picks ?? board.rounds
  const shared = board.teams[0] ? picksOf(board.teams[0]) : board.rounds
  const [different, setDifferent] = useState(() =>
    board.teams.some((t) => picksOf(t) !== shared)
  )
  const total = board.teams.reduce((n, t) => n + picksOf(t), 0)

  function toggleDifferent(next: boolean) {
    setDifferent(next)
    if (next ? board.teams.some((t) => t.max_picks == null) : true) {
      onSetAllLimits(shared)
    }
  }
  const unsaved =
    order.join(',') !== board.teams.map((t) => t.preference_list_id).join(',')

  return (
    <>
      <Card padding="none" className="flex flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionLabel>Draft order</SectionLabel>
          <span className="text-text-subtle text-xs">
            {total} picks
            {placementRounds > 0 &&
              ` + ${order.length * placementRounds} placed`}
          </span>
        </div>

        <p className="text-text-muted -mt-1 text-sm">
          Snake order: round 1 runs top to bottom, round 2 back up, so the last
          team picks twice at the turn.
        </p>

        {order.length === 0 ? (
          <p className="text-text-muted text-sm">
            No teams yet. Create them on the Teams page.
          </p>
        ) : (
          <DndContext
            id="draftsetup-280"
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={order}
              strategy={verticalListSortingStrategy}
            >
              <ol className="flex flex-col gap-2">
                {order.map((id, index) => (
                  <SeatRow
                    key={id}
                    id={id}
                    index={index}
                    total={order.length}
                    name={byId.get(id)?.name ?? id}
                    memberNames={byId.get(id)?.member_names ?? []}
                    onMove={onMove}
                    limit={
                      seated.has(id) ? picksOf(seated.get(id)!) : undefined
                    }
                    onLimitChange={
                      different && seated.has(id)
                        ? (n) => onSetLimit(seated.get(id)!.id, n)
                        : undefined
                    }
                  />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
        )}
      </Card>

      <Card padding="none" className="flex flex-col gap-3 p-5">
        <SectionLabel>Picks per team</SectionLabel>
        <div className="flex flex-wrap items-center gap-4">
          {!different && (
            <Input
              type="number"
              min={1}
              value={sharedText ?? String(shared)}
              onChange={(e) => setSharedText(e.target.value)}
              onBlur={() => {
                if (sharedText === null) return
                const n = Number(sharedText)
                setSharedText(null)
                if (Number.isInteger(n) && n >= 1 && n !== shared) {
                  onSetAllLimits(n)
                }
              }}
              aria-label="Picks per team"
              className="h-9 w-24"
            />
          )}
          <label className="text-text-muted flex items-center gap-2 text-sm">
            <Checkbox
              checked={different}
              onCheckedChange={(v) => toggleDifferent(v === true)}
            />
            Different for each team
          </label>
        </div>
        {different && (
          <p className="text-text-subtle text-xs">
            Set each team&apos;s number in the order above.
          </p>
        )}
      </Card>

      {placements}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          onClick={onStart}
          disabled={starting || saving || order.length === 0 || !!startBlocked}
        >
          {(starting || saving) && (
            <Loader2 className="animate-spin" size={14} />
          )}
          Start draft
        </Button>
        {unsaved && order.length > 0 && (
          <Button variant="outline" onClick={onSave} disabled={saving}>
            Save order
          </Button>
        )}
        {startBlocked && (
          <span className="text-text-muted text-sm">{startBlocked}</span>
        )}
      </div>
    </>
  )
}

// One seat in the order. Drag to move it anywhere; the arrows stay as the
// keyboard- and precision-friendly fallback, the same pairing the form
// builder's question cards use.
function SeatRow({
  id,
  index,
  total,
  name,
  memberNames,
  onMove,
  limit,
  onLimitChange,
}: {
  id: string
  index: number
  total: number
  name: string
  memberNames: string[]
  onMove: (index: number, direction: -1 | 1) => void
  limit?: number
  onLimitChange?: (maxPicks: number | null) => void
}) {
  const [limitText, setLimitText] = useState<string | null>(null)
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id })

  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
      }}
      className="flex items-center gap-2 border border-gray-200 bg-white px-3 py-2.5"
    >
      <button
        type="button"
        aria-label={`Drag ${name} to reorder`}
        className="text-text-faint hover:text-text-subtle cursor-grab touch-none p-1 hover:bg-gray-100 active:cursor-grabbing pointer-coarse:p-2"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-4 w-4" />
      </button>
      <span className="bg-ink/10 text-ink flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
        {index + 1}
      </span>
      <div className="min-w-0 flex-1">
        <span className="text-text-default block truncate text-sm font-medium">
          {name}
        </span>
        <span className="text-text-subtle block truncate text-xs">
          {memberNames.length ? memberNames.join(', ') : 'No members'}
        </span>
      </div>
      {onLimitChange && (
        <Input
          type="number"
          min={0}
          value={limitText ?? (limit == null ? '' : String(limit))}
          onChange={(e) => setLimitText(e.target.value)}
          onBlur={() => {
            if (limitText === null) return
            const n = Number(limitText)
            setLimitText(null)
            if (Number.isInteger(n) && n >= 0 && n !== limit) onLimitChange(n)
          }}
          aria-label={`Most picks for ${name}`}
          title="Most applicants this team takes"
          className="h-8 w-24"
        />
      )}
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => onMove(index, -1)}
          disabled={index === 0}
          aria-label={`Move ${name} up`}
          className="text-text-subtle hover:text-ink disabled:hover:text-text-subtle p-1 transition-colors disabled:opacity-30 pointer-coarse:p-2"
        >
          <ArrowUp size={14} />
        </button>
        <button
          type="button"
          onClick={() => onMove(index, 1)}
          disabled={index === total - 1}
          aria-label={`Move ${name} down`}
          className="text-text-subtle hover:text-ink disabled:hover:text-text-subtle p-1 transition-colors disabled:opacity-30 pointer-coarse:p-2"
        >
          <ArrowDown size={14} />
        </button>
      </div>
    </li>
  )
}
