'use client'

import { Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SegmentedTabs } from '@/components/ui/segmented-tabs'
import type { CandidateView } from '@/lib/queries/candidate-views'

export const BUILT_IN_VIEWS = [
  { id: 'rating', label: 'By rating' },
  { id: 'team', label: 'By team' },
] as const

export type BuiltInView = (typeof BUILT_IN_VIEWS)[number]['id']

export function isBuiltIn(id: string): id is BuiltInView {
  return BUILT_IN_VIEWS.some((v) => v.id === id)
}

// The built-in layouts plus the chiefs' saved views; chiefs also get add/edit/delete.
export function ViewTabs({
  views,
  value,
  onChange,
  canManage,
  onNew,
  onEdit,
  onDelete,
}: {
  views: CandidateView[]
  value: string
  onChange: (id: string) => void
  canManage: boolean
  onNew: () => void
  onEdit: (view: CandidateView) => void
  onDelete: (view: CandidateView) => void
}) {
  const active = views.find((v) => v.id === value)
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <div className="max-w-full min-w-0 overflow-x-auto">
        <SegmentedTabs
          tabs={[
            ...BUILT_IN_VIEWS,
            ...views.map((v) => ({ id: v.id, label: v.name })),
          ]}
          value={value}
          onChange={onChange}
        />
      </div>
      {canManage && (
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {active && (
            <>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={`Edit ${active.name}`}
                title="Edit view"
                onClick={() => onEdit(active)}
              >
                <Pencil size={14} />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={`Delete ${active.name}`}
                title="Delete view"
                onClick={() => onDelete(active)}
              >
                <Trash2 size={14} />
              </Button>
            </>
          )}
          <Button type="button" size="sm" onClick={onNew}>
            <Plus size={14} /> New view
          </Button>
        </div>
      )}
    </div>
  )
}
