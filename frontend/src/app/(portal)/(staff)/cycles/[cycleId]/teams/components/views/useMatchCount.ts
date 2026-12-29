'use client'

import { useEffect, useState } from 'react'
import type { AnswerFilterParam } from '@/lib/api/types'
import {
  buildFilterRequest,
  parseViewConfig,
  toSavedConfig,
  type ViewConfig,
} from '@/lib/candidate-views/config'
import { useApplicationPage } from '@/lib/queries/applications'
import { CANDIDATE_STAGES } from '../candidateStages'

const DEBOUNCE_MS = 400

// How many people a draft view would hold: one row and the server's total, no columns, once editing pauses.
export function useMatchCount(
  cycleId: string,
  roleId: string,
  config: ViewConfig
) {
  const [settled, setSettled] = useState(config)
  useEffect(() => {
    const t = setTimeout(() => setSettled(config), DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [config])

  // Round-tripping through the saved shape drops half-filled rows, as saving would.
  const filters = buildFilterRequest(parseViewConfig(toSavedConfig(settled)))
  const page = useApplicationPage(
    {
      ...filters,
      answer_filters: filters.answer_filters as AnswerFilterParam[] | undefined,
      cycle_id: cycleId,
      role_id: roleId,
      stages: CANDIDATE_STAGES,
      limit: 1,
    },
    undefined,
    { enabled: !!cycleId && !!roleId }
  )
  return {
    count: page.data?.total,
    isLoading: page.isLoading || settled !== config,
    isError: page.isError,
  }
}
