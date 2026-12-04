'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  DEFAULT_VIEW_CONFIG,
  hasBadRange,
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
import { LayoutPicker } from './LayoutPicker'
import { SortPicker } from './SortPicker'
import { useMatchCount } from './useMatchCount'
import { useViewFields } from './useViewFields'

function Section({
  title,
  hint,
  children,
}: {
  title: string
  hint?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="flex flex-col gap-3 border-t border-gray-200 py-5 first:border-t-0 first:pt-0">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-ink text-sm font-semibold">{title}</h3>
        {hint && <p className="text-text-muted text-xs">{hint}</p>}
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
      <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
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
  const badRange = hasBadRange(config)
  const ready = !!name.trim() && (!board || !!config.group_by) && !badRange

  const preview = useMatchCount(cycleId, roleId, config)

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
    <form onSubmit={save} className="flex min-h-0 flex-col">
      <DialogHeader className="border-b border-gray-200 px-6 pt-5 pb-4">
        <DialogTitle>{view ? 'Edit view' : 'New view'}</DialogTitle>
        <DialogDescription>
          For {roleName}. Everyone reviewing this cycle can switch to it.
        </DialogDescription>
      </DialogHeader>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        <Section title="Name">
          <Label htmlFor="view-name" className="sr-only">
            Name
          </Label>
          <Input
            id="view-name"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Strong technical"
          />
        </Section>

        <Section title="Layout">
          <LayoutPicker
            value={config.layout}
            onChange={(layout) => set({ layout })}
          />
          {board && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-text-muted text-sm">
                One column for each
              </span>
              <FieldSelect
                label="Group by"
                placeholder="Pick a field…"
                options={catalog.filter((f) => f.groupable)}
                value={config.group_by}
                onChange={(key) => setConfig((c) => withGroupBy(c, key))}
              />
              {!config.group_by && (
                <span className="text-destructive text-xs">
                  Pick a field to group the board by.
                </span>
              )}
            </div>
          )}
        </Section>

        <Section
          title="Who's in it"
          hint={`Everyone in Decisions for ${roleName} who matches all of these.`}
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

        <Section
          title={board ? 'On each card' : 'Columns'}
          hint={
            board
              ? 'Details shown under each name.'
              : 'In this order, after the name.'
          }
        >
          <FieldListEditor
            catalog={catalog}
            value={config.columns}
            onChange={(columns) => set({ columns })}
            omit={board ? config.group_by : undefined}
          />
        </Section>

        <Section
          title="Order"
          hint={board ? 'How cards are ordered in each column.' : undefined}
        >
          <SortPicker
            catalog={catalog}
            value={config.sort}
            onChange={(sort) => set({ sort })}
          />
        </Section>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-gray-200 px-6 py-4">
        <p className="text-text-muted text-sm" aria-live="polite">
          {error ? (
            <span role="alert" className="text-destructive">
              Couldn&apos;t save the view. Check its filters and try again.
            </span>
          ) : badRange || preview.isError ? (
            'Fix the highlighted filters to see who matches.'
          ) : preview.isLoading ? (
            'Counting…'
          ) : (
            <>
              <span className="text-ink font-medium tabular-nums">
                {preview.count ?? 0}
              </span>{' '}
              {preview.count === 1 ? 'candidate matches' : 'candidates match'}
            </>
          )}
        </p>
        <span className="flex-1" />
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving || !ready}>
          {view ? 'Save changes' : 'Create view'}
        </Button>
      </div>
    </form>
  )
}
