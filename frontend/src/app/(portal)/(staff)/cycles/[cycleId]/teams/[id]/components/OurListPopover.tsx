'use client'

import { useEffect, useEffectEvent, useState } from 'react'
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
import { GripVertical, ListOrdered, X } from 'lucide-react'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Tooltip } from '@/components/Tooltip'
import type { InterviewRating } from '@/lib/api/types'
import { cn } from '@/lib/utils'
import { RatingChip } from './LeadTeamTab'

type Entry = { application_id: string; full_name: string }

export function OurListPopover({
  entries,
  ratings,
  locked,
  currentId,
  onOpen,
  onRemove,
  onDragEnd,
}: {
  entries: Entry[]
  ratings: Record<string, InterviewRating | undefined>
  locked: boolean
  currentId?: string
  onOpen: (applicationId: string, ids: string[]) => void
  onRemove: (applicationId: string) => void
  onDragEnd: (e: DragEndEvent) => void
}) {
  const ids = entries.map((e) => e.application_id)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )
  const [open, setOpen] = useState(false)
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key.toLowerCase() !== 'l') return
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const t = e.target as HTMLElement | null
    if (t?.closest('input, textarea, select, [contenteditable="true"]')) return
    e.preventDefault()
    setOpen((o) => !o)
  })
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip label="Our list (L)" side="bottom" disabled={open}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`Our list, ${entries.length}`}
            className="text-text-muted hover:text-ink flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors hover:bg-gray-100"
          >
            <ListOrdered size={15} />
            <span className="tabular-nums">{entries.length}</span>
          </button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-baseline justify-between border-b border-gray-200 px-3 py-2">
          <span className="text-ink text-sm font-medium">Our list</span>
        </div>
        {entries.length === 0 ? (
          <p className="text-text-subtle px-3 py-6 text-center text-sm">
            No one yet.
          </p>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={onDragEnd}
          >
            <SortableContext items={ids} strategy={verticalListSortingStrategy}>
              <ol className="max-h-96 overflow-y-auto py-1">
                {entries.map((e, i) => (
                  <Row
                    key={e.application_id}
                    entry={e}
                    rank={i + 1}
                    rating={ratings[e.application_id]}
                    locked={locked}
                    current={e.application_id === currentId}
                    onOpen={() => onOpen(e.application_id, ids)}
                    onRemove={() => onRemove(e.application_id)}
                  />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
        )}
      </PopoverContent>
    </Popover>
  )
}

function Row({
  entry,
  rank,
  rating,
  locked,
  current,
  onOpen,
  onRemove,
}: {
  entry: Entry
  rank: number
  rating?: InterviewRating
  locked: boolean
  current: boolean
  onOpen: () => void
  onRemove: () => void
}) {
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
      }}
      className={cn(
        'group/item flex items-center gap-2 px-2 py-1.5',
        isDragging ? 'relative z-10 bg-white shadow-md' : 'hover:bg-gray-50',
        current && 'bg-gray-100'
      )}
    >
      {!locked && (
        <button
          type="button"
          aria-label={`Reorder ${entry.full_name}`}
          className="text-text-subtle hover:text-ink cursor-grab touch-none active:cursor-grabbing"
          {...attributes}
          {...listeners}
        >
          <GripVertical size={13} />
        </button>
      )}
      <span className="text-text-subtle w-4 shrink-0 text-xs tabular-nums">
        {rank}
      </span>
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          'text-ink min-w-0 flex-1 truncate text-left text-sm hover:underline',
          current && 'font-medium'
        )}
      >
        {entry.full_name}
      </button>
      <RatingChip rating={rating} />
      {!locked && (
        <button
          type="button"
          aria-label={`Remove ${entry.full_name}`}
          onClick={onRemove}
          className="text-text-subtle hover:text-ink opacity-0 transition-opacity group-hover/item:opacity-100 focus-visible:opacity-100"
        >
          <X size={13} />
        </button>
      )}
    </li>
  )
}
