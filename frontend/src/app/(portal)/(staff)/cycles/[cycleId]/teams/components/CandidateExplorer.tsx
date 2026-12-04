'use client'

import { useMemo, useState } from 'react'
import { LockedNotice } from '@/components/ui/locked-notice'
import { SearchInput } from '@/components/ui/search-input'
import {
  FilterChips,
  type AnswerFilter,
  type FilterChangeHandler,
} from '@/app/(portal)/(staff)/cycles/[cycleId]/applicants/components/FilterButton'
import { useApplicationFilters } from '@/app/(portal)/(staff)/cycles/[cycleId]/applicants/components/useApplicationFilters'
import type { ListAction } from './AddToMyList'
import { CandidatesBoard } from './CandidatesBoard'
import { CompareTable } from './CompareTable'
import { useOtherTeamsHidden } from '@/lib/queries/preference-lists'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { managesCycle } from '@/lib/blind-review'
import {
  useCandidateViews,
  useDeleteCandidateView,
  type CandidateView,
} from '@/lib/queries/candidate-views'
import { useStaffAccess } from '@/lib/queries/cycle-staff'
import { useCycleRoles } from '@/lib/queries/roles'
import { SavedViewContent } from './views/SavedViewContent'
import { ViewEditorDialog } from './views/ViewEditorDialog'
import { ViewTabs, isBuiltIn } from './views/ViewTabs'

export function CandidateExplorer({
  cycleId,
  roleId,
  listAction,
  filterable = true,
  fullPageHref,
}: {
  cycleId: string
  roleId: string
  listAction?: ListAction
  filterable?: boolean
  fullPageHref?: (applicationId: string) => string
}) {
  const teamsHidden = useOtherTeamsHidden(cycleId)
  const [picked, setPicked] = useState('rating')
  const { data: views = [] } = useCandidateViews(cycleId, roleId)
  const saved = views.find((v) => v.id === picked)
  // A deleted view, or one from another position, falls back to the default.
  const view = saved ? saved.id : isBuiltIn(picked) ? picked : 'rating'
  const access = useStaffAccess()
  const canManage = !access.isLoading && managesCycle(access, cycleId)
  const { roleLabel } = useCycleRoles(cycleId)
  const [editing, setEditing] = useState<CandidateView | 'new' | null>(null)
  const [deleting, setDeleting] = useState<CandidateView | null>(null)
  const remove = useDeleteCandidateView()
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState<AnswerFilter[]>([])
  const defaultRoles = useMemo(() => (roleId ? [roleId] : []), [roleId])
  const {
    columns,
    hasAvailability,
    availabilityOptions,
    tagNames,
    filterParams,
  } = useApplicationFilters({ cycleId, defaultRoles, filters, setFilters })

  const handleFilterChange: FilterChangeHandler = (f, action) => {
    if (!f) return
    setFilters((prev) =>
      action === 'remove'
        ? prev.filter((x) => x.question_id !== f.question_id)
        : action === 'update'
          ? prev.map((x) => (x.question_id === f.question_id ? f : x))
          : [...prev, f]
    )
  }

  const viewProps = {
    cycleId,
    roleId,
    filterParams,
    filtered: filters.length > 0,
    search,
    listAction,
    fullPageHref,
    wanted: filters
      .filter((f) => f.special === 'wanted')
      .flatMap((f) => (Array.isArray(f.values) ? f.values : [f.values])),
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <ViewTabs
        views={views}
        value={view}
        onChange={setPicked}
        canManage={canManage}
        onNew={() => setEditing('new')}
        onEdit={setEditing}
        onDelete={setDeleting}
      />
      <div className="flex flex-wrap items-start gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search applicants"
          className="sm:w-64"
        />
        {filterable && !saved && (
          <div className="min-w-0 flex-1">
            <FilterChips
              size="lg"
              filters={filters}
              columns={columns}
              onFilterChange={handleFilterChange}
              hasAvailability={hasAvailability}
              availabilityOptions={availabilityOptions}
              hiddenSpecials={['role', 'stage']}
              tagNames={tagNames}
              wantedFilter
            />
          </div>
        )}
      </div>
      {teamsHidden && (
        <LockedNotice>
          Other teams&apos; picks show up once your team submits its list.
        </LockedNotice>
      )}
      {saved ? (
        <SavedViewContent
          key={saved.id}
          view={saved}
          cycleId={cycleId}
          roleId={roleId}
          search={search}
          listAction={listAction}
          fullPageHref={fullPageHref}
        />
      ) : view === 'rating' ? (
        <CandidatesBoard {...viewProps} />
      ) : (
        <CompareTable {...viewProps} />
      )}

      {canManage && (
        <>
          <ViewEditorDialog
            open={editing !== null}
            onOpenChange={(open) => !open && setEditing(null)}
            cycleId={cycleId}
            roleId={roleId}
            roleName={roleLabel(roleId)}
            view={editing === 'new' ? undefined : (editing ?? undefined)}
            nextOrder={views.length}
            onSaved={(v) => setPicked(v.id)}
          />
          <ConfirmDialog
            open={deleting !== null}
            onOpenChange={(open) => !open && setDeleting(null)}
            title={`Delete “${deleting?.name}”?`}
            description="It disappears for everyone reviewing this cycle."
            confirmLabel="Delete view"
            confirmVariant="destructive"
            pending={remove.isPending}
            onConfirm={() =>
              deleting &&
              remove.mutate(deleting, {
                onSuccess: () => {
                  setDeleting(null)
                  setPicked('rating')
                },
              })
            }
          />
        </>
      )}
    </div>
  )
}
