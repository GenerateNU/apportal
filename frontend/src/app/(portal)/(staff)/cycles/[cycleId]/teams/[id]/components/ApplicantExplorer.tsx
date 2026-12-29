'use client'

import { useMemo, useState } from 'react'
import { ChevronDown, LayoutGrid } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { SearchInput } from '@/components/ui/search-input'
import { Skeleton } from '@/components/ui/skeleton'
import type { CycleTag } from '@/lib/api/types'
import { groupApplicants } from '@/lib/candidate-views/board'
import {
  DEFAULT_VIEW_CONFIG,
  type ViewConfig,
} from '@/lib/candidate-views/config'
import { useApplications } from '@/lib/queries/applications'
import { useCandidateViews } from '@/lib/queries/candidate-views'
import {
  FilterChips,
  type AnswerFilter,
  type FilterChangeHandler,
} from '@/app/(portal)/(staff)/cycles/[cycleId]/applicants/components/FilterButton'
import { useApplicationFilters } from '@/app/(portal)/(staff)/cycles/[cycleId]/applicants/components/useApplicationFilters'
import type { ListAction } from '../../components/AddToMyList'
import { useViewData } from '../../components/views/useViewData'
import { useViewFields } from '../../components/views/useViewFields'
import { ViewBoard } from '../../components/views/ViewBoard'
import { ViewTable } from '../../components/views/ViewTable'
import { CANDIDATE_STAGES } from '../../components/candidateStages'

const BY_INTERVIEW = 'interview'
const BY_TEAMS = 'teams'

export function ApplicantExplorer({
  cycleId,
  roleId,
  teamIds,
  ranks,
  tagsFor,
  teamsHidden,
  listAction,
  onOpen,
}: {
  cycleId: string
  roleId: string
  teamIds: string[]
  ranks: Map<string, number>
  tagsFor: (applicationId: string) => CycleTag[]
  teamsHidden: boolean
  listAction: ListAction
  onOpen: (applicationId: string, ids: string[]) => void
}) {
  const [picked, setPicked] = useState(BY_INTERVIEW)
  const [search, setSearch] = useState('')
  const [hideRanked, setHideRanked] = useState(false)
  const [filters, setFilters] = useState<AnswerFilter[]>([])

  const { data: views = [] } = useCandidateViews(cycleId, roleId)
  const view = views.find((v) => v.id === picked)
  const tab =
    view || (picked === BY_TEAMS && !teamsHidden) ? picked : BY_INTERVIEW
  const config: ViewConfig = useMemo(
    () =>
      view?.config ??
      (tab === BY_TEAMS
        ? {
            ...DEFAULT_VIEW_CONFIG,
            layout: 'table',
            columns: [
              'rating',
              ...teamIds.map((id) => `team_rank:${id}`),
              'teams_count',
            ],
            group_by: undefined,
            sort: 'teams_count:desc',
          }
        : {
            ...DEFAULT_VIEW_CONFIG,
            layout: 'kanban',
            columns: teamsHidden ? ['rating'] : ['rating', 'teams_count'],
            group_by: 'rating',
          }),
    [view, tab, teamIds, teamsHidden]
  )
  const catalog = useViewFields(cycleId, roleId)
  const data = useViewData({ cycleId, roleId, config, fields: catalog, search })

  const defaultRoles = useMemo(() => [roleId], [roleId])
  const {
    columns: filterColumns,
    hasAvailability,
    availabilityOptions,
    tagNames,
    filterParams,
  } = useApplicationFilters({ cycleId, defaultRoles, filters, setFilters })
  const filtering = filters.length > 0
  const { data: filtered = [], isLoading: filterLoading } = useApplications(
    { cycle_id: cycleId, ...filterParams, stages: CANDIDATE_STAGES },
    undefined,
    { enabled: filtering }
  )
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

  const rows = useMemo(() => {
    const keep = filtering ? new Set(filtered.map((a) => a.id)) : null
    return data.rows
      .filter((a) => !keep || keep.has(a.id))
      .filter((a) => !hideRanked || !ranks.has(a.id))
  }, [data.rows, filtering, filtered, hideRanked, ranks])
  const byId = useMemo(() => new Map(rows.map((a) => [a.id, a])), [rows])

  const fields = useMemo(
    () =>
      config.columns
        .filter((k) => !data.locked.has(k))
        .map((k) => catalog.find((c) => c.key === k))
        .filter((f) => !!f),
    [config.columns, data.locked, catalog]
  )
  const kanban = config.layout === 'kanban'
  const groupBy =
    config.group_by && !data.locked.has(config.group_by)
      ? config.group_by
      : 'rating'
  const groupField = catalog.find((f) => f.key === groupBy)
  const lanes = useMemo(
    () =>
      groupApplicants({
        appIds: rows.map((a) => a.id),
        columns: data.columns,
        groupBy,
        options: groupField?.options,
      }),
    [rows, data.columns, groupBy, groupField]
  )
  const order = kanban ? lanes.flatMap((l) => l.appIds) : rows.map((a) => a.id)
  const tagById = useMemo(
    () => new Map(rows.flatMap((a) => tagsFor(a.id)).map((t) => [t.id, t])),
    [rows, tagsFor]
  )

  const builtIn = [
    { id: BY_INTERVIEW, label: 'By interview' },
    ...(teamsHidden ? [] : [{ id: BY_TEAMS, label: 'By teams' }]),
  ]
  const current = builtIn.find((t) => t.id === tab) ?? {
    id: tab,
    label: view?.name ?? 'By interview',
  }

  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="text-ink inline-flex h-8 max-w-56 items-center gap-1.5 rounded-md border border-gray-200 bg-white px-2.5 text-xs font-medium transition-colors hover:bg-gray-50"
            >
              <LayoutGrid className="text-text-subtle h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{current.label}</span>
              <ChevronDown className="text-text-subtle h-3.5 w-3.5 shrink-0" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            className="max-h-80 w-60 overflow-y-auto"
          >
            <DropdownMenuRadioGroup value={tab} onValueChange={setPicked}>
              {builtIn.map((t) => (
                <DropdownMenuRadioItem key={t.id} value={t.id}>
                  {t.label}
                </DropdownMenuRadioItem>
              ))}
              {views.length > 0 && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="text-text-subtle text-xs font-normal">
                    Chief views
                  </DropdownMenuLabel>
                  {views.map((v) => (
                    <DropdownMenuRadioItem key={v.id} value={v.id}>
                      <span className="truncate">{v.name}</span>
                    </DropdownMenuRadioItem>
                  ))}
                </>
              )}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <SearchInput
          size="sm"
          value={search}
          onChange={setSearch}
          placeholder="Search"
          className="sm:w-44"
        />
        <FilterChips
          compact
          filters={filters}
          columns={filterColumns}
          onFilterChange={handleFilterChange}
          hasAvailability={hasAvailability}
          availabilityOptions={availabilityOptions}
          hiddenSpecials={['role', 'stage']}
          tagNames={tagNames}
        />
        <label className="text-text-muted ml-auto flex h-7 items-center gap-2 text-sm">
          <Checkbox
            checked={hideRanked}
            onCheckedChange={(v) => setHideRanked(v === true)}
          />
          Hide ones on our list
        </label>
      </div>

      {data.isLoading || (filtering && filterLoading) ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : data.isError ? (
        <p className="text-text-subtle py-8 text-center text-sm">
          Couldn&apos;t load this view. A chief can edit it to fix it.
        </p>
      ) : rows.length === 0 && !kanban ? (
        <p className="text-text-subtle py-8 text-center text-sm">
          {search || filtering || view || hideRanked
            ? 'No one matches.'
            : 'No one is in Decisions for this position yet.'}
        </p>
      ) : kanban ? (
        <ViewBoard
          lanes={lanes}
          groupField={groupField}
          byId={byId}
          columns={data.columns}
          fields={fields.filter((f) => f.key !== groupBy)}
          tagById={tagById}
          listAction={listAction}
          onOpen={(id) => onOpen(id, order)}
        />
      ) : (
        <ViewTable
          rows={rows}
          columns={data.columns}
          fields={fields}
          tagById={tagById}
          listAction={listAction}
          onOpen={(id) => onOpen(id, order)}
        />
      )}
    </section>
  )
}
