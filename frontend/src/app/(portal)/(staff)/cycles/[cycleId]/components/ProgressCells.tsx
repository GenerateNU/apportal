'use client'

import { Pencil } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { DateTimePicker } from '@/components/ui/datetime-picker'
import { formatDeadline, timeLeft } from '@/lib/deadline'
import { cn } from '@/lib/utils'

export function Ratio({
  done,
  total,
  unit,
}: {
  done: number
  total: number
  unit?: string
}) {
  return (
    <>
      <span className="font-semibold">{done}</span>
      <span className="text-text-subtle"> / {total}</span>
      {unit && <span className="text-text-muted text-sm"> {unit}</span>}
    </>
  )
}

export function ViewCell({
  active,
  onSelect,
  title,
  value,
  bar,
  foot,
}: {
  active: boolean
  onSelect: () => void
  title: string
  value: React.ReactNode
  bar?: { label: string; fill: string; count: number }[]
  foot?: React.ReactNode
}) {
  return (
    <div
      role="tab"
      tabIndex={0}
      aria-selected={active}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelect()
        }
      }}
      className={cn(
        'flex cursor-pointer border-t-2 px-4 transition-colors not-last:border-r-gray-200 sm:not-last:border-r',
        foot === undefined
          ? 'items-center justify-between gap-3 py-2.5'
          : 'flex-col gap-1 py-2.5',
        active
          ? 'border-t-ink bg-white'
          : 'border-t-transparent bg-gray-50 hover:bg-white'
      )}
    >
      <span className="flex min-h-5 items-center justify-between gap-3">
        <span
          className={cn(
            'text-xs font-medium',
            active ? 'text-ink' : 'text-text-muted'
          )}
        >
          {title}
        </span>
        {foot !== undefined && (
          <span className="text-text-muted flex flex-wrap items-center justify-end gap-x-3 text-xs">
            {foot}
          </span>
        )}
      </span>
      <span className="flex items-center gap-3">
        <span
          className={cn(
            'text-ink tabular-nums',
            foot === undefined ? 'text-sm' : 'text-base'
          )}
        >
          {value}
        </span>
        {bar && (
          <span
            className="flex h-1.5 min-w-0 flex-1 gap-0.5 bg-gray-100"
            title={bar.map((g) => `${g.label}: ${g.count}`).join(', ')}
          >
            {bar.map(
              (g) =>
                g.count > 0 && (
                  <span
                    key={g.label}
                    className={cn('h-full', g.fill)}
                    style={{ flexGrow: g.count }}
                  />
                )
            )}
          </span>
        )}
      </span>
    </div>
  )
}

export function ShortDue({
  due,
  onSave,
  disabled,
  label = 'Due',
}: {
  due?: Date
  onSave: (date: Date) => void
  disabled?: boolean
  label?: string
}) {
  return (
    <DateTimePicker
      value={due}
      disabled={disabled}
      onValueChange={onSave}
      trigger={
        <button
          type="button"
          className="group -mx-1.5 flex items-center gap-2 px-1.5 py-0.5 text-left hover:bg-gray-50"
        >
          <span
            title={due ? formatDeadline(due) : undefined}
            className="text-text-muted text-xs whitespace-nowrap"
          >
            {!due
              ? 'Set due date'
              : timeLeft(due).passed
                ? timeLeft(due).text
                : `${label} ${timeLeft(due).text}`}
          </span>
          <Pencil
            size={13}
            className="text-text-subtle group-hover:text-ink shrink-0"
          />
        </button>
      }
    />
  )
}

export const PEOPLE_GRID =
  'grid grid-cols-[minmax(9rem,1.2fr)_minmax(6rem,2fr)_4.5rem_6.5rem] items-center gap-6'

export function ListHead({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'text-text-subtle flex items-center gap-4 border-b border-gray-200 bg-gray-50 px-5 py-2 text-xs font-medium',
        className
      )}
    >
      {children}
    </div>
  )
}

export type WorkState = 'done' | 'in_progress' | 'not_started'

const WORK_BADGE: Record<WorkState, { label: string; className: string }> = {
  done: { label: 'Done', className: 'bg-green-50 text-green-700' },
  in_progress: {
    label: 'In progress',
    className: 'bg-amber-50 text-amber-700',
  },
  not_started: { label: 'Not started', className: 'text-text-muted' },
}

export function WorkBadge({
  state,
  label,
}: {
  state: WorkState
  label?: string
}) {
  const b = WORK_BADGE[state]
  return <Badge className={b.className}>{label ?? b.label}</Badge>
}
