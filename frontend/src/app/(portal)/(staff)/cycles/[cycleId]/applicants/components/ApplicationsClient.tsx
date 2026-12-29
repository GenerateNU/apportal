'use client'

import { useIsChief } from '@/lib/queries/cycle-staff'
import { redirect } from 'next/navigation'
import { cn } from '@/lib/utils'
import { PAGE_TOP, PAGE_X } from '@/components/ui/page-shell'

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { WrittenAnswer } from '@/lib/api/types'
import { usePersistedFilters } from '@/hooks/usePersistedFilters'
import { useAnswersByApplicationIdBatches } from '@/lib/queries/answers'
import {
  useApplicationSummary,
  useInfiniteApplications,
} from '@/lib/queries/applications'
import { useCycleScope } from '@/hooks/useCycleScope'
import { useMyCycles } from '@/lib/queries/cycle-staff'
import { useCurrentUser } from '@/lib/queries/users'
import { Checkbox } from '@/components/ui/checkbox'
import { ORDERED_STAGES, PAGE_SIZE } from './constants'
import {
  availabilityChips,
  availabilityOptionsFor,
} from './meetingAvailability'
import type { ApplicantApplication } from './types'
import type { AnswerFilter, FilterChangeHandler } from './FilterButton'
import { TableView } from './TableView'
import { ApplicationSummary } from './ApplicationSummary'
import { useWorkflow } from '@/lib/queries/workflow'
import { useApplicationFilters } from './useApplicationFilters'
import { ApplicationDetail } from './ApplicationDetail'
import { PageHeader } from '@/components/ui/page-header'
import { SearchInput } from '@/components/ui/search-input'
import { useCycleRoles } from '@/lib/queries/roles'

// How long typing settles before the search hits the server. Long enough that
// a typed word is one request, short enough to still feel live.
const SEARCH_DEBOUNCE_MS = 250

// Persisted across visits (not just in-session) so leaving the table to look
// at an applicant and coming back doesn't reset a filter set that took several
// chips to build. Versioned, like the chief-review queue's key: if a default
// below ever changes, bump this so the old one can't resurrect itself. v2
// dropped the standalone role, which is a filter chip now; v3 added the
// Returner chip. Stored per cycle, since chips name that cycle's questions,
// tags and roles.
const FILTERS_STORAGE_KEY = 'applications-filters-v3'

type StoredFilters = {
  search: string
  filters: AnswerFilter[]
  hideOut?: boolean
}

const OUT_STAGES = new Set(['rejected', 'withdrawn'])

// A Stage chip that asks only for rejected or withdrawn wins over the toggle.
function hidingOut(stages?: string): string | undefined {
  const kept = (stages ? stages.split(',') : ORDERED_STAGES).filter(
    (s) => !OUT_STAGES.has(s)
  )
  return kept.length > 0 ? kept.join(',') : stages
}

function defaultFilters(roleFilter?: string): AnswerFilter[] {
  return roleFilter
    ? [
        {
          question_id: '__role__',
          question_text: 'Role',
          question_type: 'dropdown',
          values: [roleFilter],
          special: 'role',
        },
      ]
    : []
}

export function ApplicationsClient({
  back,
  roleFilter,
  fullPageHref,
}: {
  back?: React.ReactNode
  fullPageHref?: (applicationId: string) => string
  // A position's label to open filtered to, e.g. from a cycle's page.
  roleFilter?: string
} = {}) {
  const { data: currentUser } = useCurrentUser()
  const isChief = useIsChief()

  const [search, setSearch] = useState('')
  const [selectedApplicationId, setSelectedApplicationId] = useState<
    string | null
  >(null)
  const [filters, setFilters] = useState<AnswerFilter[]>(() =>
    defaultFilters(roleFilter)
  )
  const [hideOut, setHideOut] = useState(false)

  // The search box stays instant while the request it drives waits for a
  // pause in typing.
  const [debouncedSearch, setDebouncedSearch] = useState('')
  useEffect(() => {
    const timer = setTimeout(
      () => setDebouncedSearch(search),
      SEARCH_DEBOUNCE_MS
    )
    return () => clearTimeout(timer)
  }, [search])

  const { data: myCycles = [], isFetched: myCyclesFetched } = useMyCycles()
  const isAdmin = !!currentUser?.roles.includes('admin')
  if (myCyclesFetched && !isAdmin && !isChief && myCycles.length === 0) {
    redirect('/applicant/applications')
  }

  // The cycle is the sidebar's (or ?cycle= on the link that opened this).
  const scope = useCycleScope(isChief ? 'chief' : 'lead')
  const activeCycle = scope.cycleId
  const { data: workflow } = useWorkflow(activeCycle)
  // While applications are the current step everyone is just "submitted", so a summary says more than stages.
  const inApplications = workflow?.current_step === 'applications'
  const { data: summary = [] } = useApplicationSummary(
    activeCycle,
    inApplications && (isChief || isAdmin)
  )

  // Runs again on every cycle switch, so anything not stored resets rather
  // than carrying over from the cycle before.
  const restoreFilters = useCallback(
    (stored: Partial<StoredFilters>) => {
      setFilters(
        Array.isArray(stored.filters)
          ? stored.filters
          : defaultFilters(roleFilter)
      )
      // Both, so a restored term doesn't fire a second query a debounce later.
      setSearch(stored.search ?? '')
      setDebouncedSearch(stored.search ?? '')
      setHideOut(!!stored.hideOut)
      setSelectedApplicationId(null)
    },
    [roleFilter]
  )

  // The debounced search rather than the live one, so typing doesn't write
  // once per keystroke.
  usePersistedFilters<StoredFilters>(
    [FILTERS_STORAGE_KEY, activeCycle, roleFilter].filter(Boolean).join(':'),
    {
      search: debouncedSearch,
      filters,
      hideOut,
    },
    restoreFilters,
    !!activeCycle
  )

  // Which questions the chips can be built from, and the query params they
  // translate to — shared with the preference-list applicant pool.
  // With no Role chip, every position shows; ../page.tsx prefetches the same key.
  const { roleIds: defaultRoles, roleLabel } = useCycleRoles(activeCycle)
  const {
    roleOptions,
    columns,
    questionsByCycleRole,
    availabilityQuestionIdByRole,
    hasAvailability,
    availabilityOptions,
    tagNames,
    filterParams,
  } = useApplicationFilters({
    cycleId: activeCycle,
    defaultRoles,
    filters,
    setFilters,
  })

  // Every filter is applied in SQL, so the page the table renders is already
  // the answer — nothing below narrows it further. That is what makes the
  // totals and the stage counts trustworthy: they describe the same match,
  // counted server-side over every row rather than the page in hand.
  const listParams = useMemo(() => {
    if (!activeCycle || defaultRoles.length === 0) return undefined
    return {
      cycle_id: activeCycle,
      ...filterParams,
      ...(hideOut && { stages: hidingOut(filterParams.stages) }),
      ...(debouncedSearch && { search: debouncedSearch }),
      limit: PAGE_SIZE,
    }
  }, [activeCycle, debouncedSearch, filterParams, defaultRoles, hideOut])

  const {
    applications,
    applicationIdPages,
    total,
    isFetching: fetchingApplications,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteApplications(listParams, undefined, {
    enabled: !!listParams,
  })

  // One request per loaded page rather than one per row.
  const answerQueries = useAnswersByApplicationIdBatches(applicationIdPages)
  const answersByApplicationId = useMemo(() => {
    const map: Record<string, WrittenAnswer[]> = {}
    for (const query of answerQueries) {
      Object.assign(map, query.data ?? {})
    }
    return map
  }, [answerQueries])

  // A whole page's answers land at once, so every row in it shares its
  // batch's state. Cells read this to stay blank until then rather than
  // reporting "No response" for an answer nobody has looked up yet.
  const answersLoadingByApplicationId = useMemo(() => {
    const map: Record<string, boolean> = {}
    applicationIdPages.forEach((ids, i) => {
      const pending = answerQueries[i]?.isPending ?? true
      for (const id of ids) map[id] = pending
    })
    return map
  }, [applicationIdPages, answerQueries])

  const rows: ApplicantApplication[] = useMemo(
    () =>
      applications.map((app) => ({
        id: app.id,
        nuid: app.user_nuid,
        fullName: app.full_name,
        email: app.email,
        role: app.role_id,
        cycleId: app.cycle_id,
        stage: app.stage,
        submittedAt: app.submitted_at,
        returner: app.returner,
        roleReturner: app.role_returner,
        returnerKind: app.returner_kind,
      })),
    [applications]
  )

  const availabilityByApplicationId = useMemo(() => {
    const map: Record<string, string[]> = {}
    for (const app of applications) {
      map[app.id] = availabilityChips(
        availabilityOptionsFor(
          answersByApplicationId[app.id],
          availabilityQuestionIdByRole[app.role_id]
        )
      )
    }
    return map
  }, [applications, answersByApplicationId, availabilityQuestionIdByRole])

  // The cards drive the same Role chip the filter menu builds, so the two never disagree.
  const roleChip = filters.find((f) => f.special === 'role')
  const selectedRoleLabels = roleChip
    ? Array.isArray(roleChip.values)
      ? roleChip.values
      : [roleChip.values]
    : []
  const selectedRoleIds = summary
    .map((p) => p.role_id)
    .filter((id) => selectedRoleLabels.includes(roleLabel(id)))

  function toggleRole(roleId: string) {
    const label = roleLabel(roleId)
    const next = selectedRoleLabels.includes(label)
      ? selectedRoleLabels.filter((l) => l !== label)
      : [...selectedRoleLabels, label]
    setFilters((prev) => {
      const rest = prev.filter((f) => f.special !== 'role')
      if (next.length === 0) return rest
      const chip: AnswerFilter = {
        question_id: '__role__',
        question_text: 'Role',
        question_type: 'dropdown',
        values: next,
        special: 'role',
      }
      return roleChip
        ? prev.map((f) => (f.special === 'role' ? chip : f))
        : [...prev, chip]
    })
  }

  // Search, availability and stage are all in the query, so these rows are the page as the database returned it.
  const filtered = rows

  const handleFilterChange: FilterChangeHandler = (filter, action) => {
    if (!filter) return
    if (action === 'remove') {
      setFilters((prev) =>
        prev.filter((f) => f.question_id !== filter.question_id)
      )
      return
    }
    // Editing keeps the chip where it is; adding appends.
    setFilters((prev) =>
      action === 'update'
        ? prev.map((f) => (f.question_id === filter.question_id ? filter : f))
        : [...prev, filter]
    )
  }

  // min-h-0 is what makes the table's own pane the scroll container: without
  // it this flex item can't shrink below its content, so it grows to the
  // table's full height and the ancestor in (portal)/layout.tsx scrolls
  // instead — which leaves the sticky header with no scrollport to pin against.
  return (
    <div
      className={cn(
        'flex min-h-0 w-full flex-1 flex-col gap-8 overflow-hidden pb-6',
        PAGE_X,
        PAGE_TOP
      )}
    >
      <PageHeader
        back={back}
        title="Applicants"
        subtitle="View all applicants, filter by stage, role, or answers, and open applications to see their details and reviews."
      />

      {inApplications && summary.length > 0 && (
        <ApplicationSummary
          positions={summary}
          selectedRoleIds={selectedRoleIds}
          onToggleRole={toggleRole}
        />
      )}

      <div className="flex min-h-0 flex-1 flex-col">
        <TableView
          fullPageHref={fullPageHref}
          applicants={filtered}
          matchCount={
            filters.length > 0 || debouncedSearch || hideOut ? total : undefined
          }
          columns={columns}
          questionsByCycleRole={questionsByCycleRole}
          answersByApplicationId={answersByApplicationId}
          answersLoadingByApplicationId={answersLoadingByApplicationId}
          availabilityByApplicationId={availabilityByApplicationId}
          selectedApplicationId={selectedApplicationId}
          onSelectApplication={setSelectedApplicationId}
          filters={filters}
          onFilterChange={handleFilterChange}
          hasAvailability={hasAvailability}
          availabilityOptions={availabilityOptions}
          roleOptions={roleOptions}
          tagNames={tagNames}
          // Only dim for a fresh query, not for the append — the rows
          // already on screen stay put while the next chunk loads.
          loading={fetchingApplications && !isFetchingNextPage}
          hasMore={hasNextPage}
          loadingMore={isFetchingNextPage}
          onLoadMore={fetchNextPage}
          search={
            <div className="flex flex-wrap items-center gap-4">
              <SearchInput
                value={search}
                onChange={setSearch}
                placeholder="Search name or NUID..."
                size="sm"
                className="sm:w-60"
              />
              <label className="text-text-muted flex cursor-pointer items-center gap-2 text-sm whitespace-nowrap">
                <Checkbox
                  checked={hideOut}
                  onCheckedChange={(v) => setHideOut(v === true)}
                />
                Hide rejected &amp; withdrawn
              </label>
            </div>
          }
        />
      </div>

      {selectedApplicationId &&
        (() => {
          const selectedApp = rows.find((a) => a.id === selectedApplicationId)
          return selectedApp ? (
            <ApplicationDetail
              applicant={selectedApp}
              onClose={() => setSelectedApplicationId(null)}
              fullPageHref={fullPageHref?.(selectedApp.id)}
            />
          ) : null
        })()}
    </div>
  )
}
