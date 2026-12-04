'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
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
import { SegmentedTabs } from '@/components/ui/segmented-tabs'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  DEFAULT_VIEW_CONFIG,
  formatSort,
  parseSort,
  withGroupBy,
  type ViewConfig,
} from '@/lib/candidate-views/config'
import {
  useCreateCandidateView,
  useUpdateCandidateView,
  type CandidateView,
} from '@/lib/queries/candidate-views'
import { useInterviewForm } from '@/lib/queries/interview-forms'
import { FieldListEditor } from './FieldListEditor'
import { FieldSelect } from './FieldSelect'
import { FilterSetEditor } from './FilterSetEditor'
import { useViewFields } from './useViewFields'

const NO_SORT = '__none__'

function Section({
  title,
  hint,
  children,
}: {
  title: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <section className="flex flex-col gap-2 border-t border-gray-200 pt-4">
      <div>
        <h3 className="text-ink text-sm font-semibold">{title}</h3>
        {hint && <p className="text-text-muted text-sm">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

// Create or edit a saved view. Mounted fresh per open, so the draft starts from the view.
export function ViewEditorDialog({
  open,
  onOpenChange,
  cycleId,
  roleId,
  roleName,
  view,
  nextOrder,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  cycleId: string
  roleId: string
  roleName: string
  view?: CandidateView
  nextOrder: number
  onSaved: (view: CandidateView) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        {open && (
          <Editor
            cycleId={cycleId}
            roleId={roleId}
            roleName={roleName}
            view={view}
            nextOrder={nextOrder}
            onCancel={() => onOpenChange(false)}
            onSaved={(v) => {
              onSaved(v)
              onOpenChange(false)
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function Editor({
  cycleId,
  roleId,
  roleName,
  view,
  nextOrder,
  onCancel,
  onSaved,
}: {
  cycleId: string
  roleId: string
  roleName: string
  view?: CandidateView
  nextOrder: number
  onCancel: () => void
  onSaved: (view: CandidateView) => void
}) {
  const [name, setName] = useState(view?.name ?? '')
  const [config, setConfig] = useState<ViewConfig>(
    view?.config ?? DEFAULT_VIEW_CONFIG
  )
  const catalog = useViewFields(cycleId, roleId)
  const { data: form } = useInterviewForm(cycleId, roleId)
  const sections = form?.sections ?? []
  const interviewQuestions = form?.questions ?? []
  const create = useCreateCandidateView()
  const update = useUpdateCandidateView()
  const saving = create.isPending || update.isPending
  const error = create.error ?? update.error
  const set = (patch: Partial<ViewConfig>) =>
    setConfig((c) => ({ ...c, ...patch }))
  const board = config.layout === 'kanban'
  const sort = parseSort(config.sort)
  const groupable = catalog.filter((f) => f.groupable)
  const ready = !!name.trim() && (!board || !!config.group_by)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!ready) return
    const trimmed = name.trim()
    const saved = view
      ? await update.mutateAsync({ view, name: trimmed, config })
      : await create.mutateAsync({
          cycleId,
          roleId,
          name: trimmed,
          config,
          displayOrder: nextOrder,
        })
    onSaved(saved)
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{view ? 'Edit view' : 'New view'}</DialogTitle>
        <DialogDescription>
          For {roleName}. Everyone reviewing this cycle can switch to it.
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-wrap items-end gap-4">
        <div className="flex min-w-60 flex-1 flex-col gap-1.5">
          <Label htmlFor="view-name">Name</Label>
          <Input
            id="view-name"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Strong technical"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label>Layout</Label>
          <SegmentedTabs
            tabs={[
              { id: 'kanban', label: 'Board' },
              { id: 'table', label: 'Table' },
            ]}
            value={config.layout}
            onChange={(layout) => set({ layout })}
          />
        </div>
      </div>

      <Section
        title="Who's in it"
        hint="Everyone in Decisions for this position who matches all of these."
      >
        <FilterSetEditor
          cycleId={cycleId}
          roleId={roleId}
          value={config}
          onChange={(f) => set(f)}
          sections={sections}
          interviewQuestions={interviewQuestions}
        />
      </Section>

      {board && (
        <Section
          title="Group the board by"
          hint={
            config.group_by
              ? 'One board column for each value.'
              : 'Pick a field to group by before saving.'
          }
        >
          <FieldSelect
            label="Group by"
            placeholder="Group by…"
            options={groupable}
            value={config.group_by}
            onChange={(key) => setConfig((c) => withGroupBy(c, key))}
          />
        </Section>
      )}

      <Section
        title={board ? 'On each card' : 'Table columns'}
        hint={
          board
            ? 'Details shown under each name. The field the board is grouped by stays in the list.'
            : undefined
        }
      >
        <FieldListEditor
          catalog={catalog}
          value={config.columns}
          onChange={(columns) => set({ columns })}
          pinned={board ? config.group_by : undefined}
        />
      </Section>

      <Section title={board ? 'Card order' : 'Sort'}>
        <div className="flex flex-wrap gap-2">
          <FieldSelect
            label="Sort by"
            options={catalog}
            value={sort?.key}
            placeholder="Default order"
            onChange={(key) =>
              set({ sort: formatSort(key, sort?.desc ?? true) })
            }
          />
          <Select
            value={sort ? (sort.desc ? 'desc' : 'asc') : NO_SORT}
            onValueChange={(v) =>
              set({
                sort:
                  v === NO_SORT || !sort
                    ? undefined
                    : formatSort(sort.key, v === 'desc'),
              })
            }
            disabled={!sort}
          >
            <SelectTrigger aria-label="Sort direction" className="h-9 w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="desc">Highest first</SelectItem>
              <SelectItem value="asc">Lowest first</SelectItem>
              <SelectItem value={NO_SORT}>Default order</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </Section>

      {error && (
        <p role="alert" className="text-destructive text-sm">
          Couldn&apos;t save the view. Check its filters and columns and try
          again.
        </p>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving || !ready}>
          {view ? 'Save changes' : 'Create view'}
        </Button>
      </DialogFooter>
    </form>
  )
}
