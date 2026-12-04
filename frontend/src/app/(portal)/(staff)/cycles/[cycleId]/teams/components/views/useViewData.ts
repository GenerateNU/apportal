'use client'

import { useMemo } from 'react'
import type { ApplicationSummary, AnswerFilterParam } from '@/lib/api/types'
import {
  groupApplicants,
  type ColumnValues,
  type Lane,
} from '@/lib/candidate-views/board'
import { buildViewRequest, type ViewConfig } from '@/lib/candidate-views/config'
import type { FieldOption } from '@/lib/candidate-views/fields'
import {
  useApplicationPage,
  type ApplicationListParams,
} from '@/lib/queries/applications'

export function useViewData({
  cycleId,
  roleId,
  config,
  fields,
  search,
}: {
  cycleId: string
  roleId: string
  config: ViewConfig
  fields: FieldOption[]
  search: string
}) {
  const params = useMemo((): ApplicationListParams => {
    const req = buildViewRequest(config)
    return {
      ...req,
      cycle_id: cycleId,
      role_id: roleId,
      // Compare candidates only ever looks at people in Decisions.
      stages: 'selection',
      answer_filters: req.answer_filters as AnswerFilterParam[] | undefined,
    }
  }, [config, cycleId, roleId])
  const page = useApplicationPage(params, undefined, {
    enabled: !!cycleId && !!roleId,
  })
  const q = search.trim().toLowerCase()

  return useMemo(() => {
    const rows = (
      (page.data?.applications ?? []) as ApplicationSummary[]
    ).filter(
      (a) => !q || (a.full_name || a.user_nuid).toLowerCase().includes(q)
    )
    const byId = new Map(rows.map((a) => [a.id, a]))
    const columns = (page.data?.columns ?? {}) as ColumnValues
    const locked = new Set(page.data?.locked_columns ?? [])
    const groupBy = config.group_by
    let lanes: Lane[] = []
    if (config.layout === 'kanban' && groupBy) {
      // A blind lead can't see the grouping column, so everyone shares one lane.
      lanes = locked.has(groupBy)
        ? [{ key: 'all', label: 'Everyone', appIds: rows.map((a) => a.id) }]
        : groupApplicants({
            appIds: rows.map((a) => a.id),
            columns,
            groupBy,
            options: fields.find((f) => f.key === groupBy)?.options,
          })
    }
    return {
      rows,
      byId,
      columns,
      locked,
      lanes,
      isLoading: page.isLoading,
      isError: page.isError,
    }
  }, [page.data, page.isLoading, page.isError, q, config, fields])
}
