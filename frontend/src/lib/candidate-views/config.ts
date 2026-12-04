import type {
  AnswerFilterInput,
  Config,
  InterviewAnswerFilterInput,
  ScoreFilterInput,
} from '@/generated/model'

// A saved view's config, with the backend's optional lists filled in.
export interface ViewConfig {
  layout: 'table' | 'kanban'
  // Table columns, or the details on each card; a kanban's group_by is one of them.
  columns: string[]
  group_by?: string
  sort?: string
  answer_filters: AnswerFilterInput[]
  rating_filters: string[]
  tag_ids: string[]
  returner?: boolean
  interview_answer_filters: InterviewAnswerFilter[]
  score_filters: ScoreFilter[]
}

export type InterviewAnswerFilter = Omit<
  InterviewAnswerFilterInput,
  'values'
> & {
  values?: string[]
}
export type ScoreFilter = Omit<ScoreFilterInput, 'section_ids'> & {
  section_ids?: string[]
}

export type ViewFilters = Pick<
  ViewConfig,
  | 'answer_filters'
  | 'rating_filters'
  | 'tag_ids'
  | 'returner'
  | 'interview_answer_filters'
  | 'score_filters'
>

export const MAX_COLUMNS = 20

export const DEFAULT_VIEW_CONFIG: ViewConfig = {
  layout: 'kanban',
  columns: ['rating'],
  group_by: 'rating',
  answer_filters: [],
  rating_filters: [],
  tag_ids: [],
  interview_answer_filters: [],
  score_filters: [],
}

export function parseSort(sort: string | undefined) {
  if (!sort) return null
  const i = sort.lastIndexOf(':')
  const dir = sort.slice(i + 1)
  return dir === 'asc' || dir === 'desc'
    ? { key: sort.slice(0, i), desc: dir === 'desc' }
    : { key: sort, desc: false }
}

export const formatSort = (key: string, desc: boolean) =>
  `${key}:${desc ? 'desc' : 'asc'}`

const strings = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []

export function parseViewConfig(c: Config | undefined): ViewConfig {
  if (!c) return DEFAULT_VIEW_CONFIG
  return {
    layout: c.layout === 'kanban' ? 'kanban' : 'table',
    columns: strings(c.columns),
    ...(c.group_by && { group_by: c.group_by }),
    ...(c.sort && { sort: c.sort }),
    answer_filters: c.answer_filters ?? [],
    rating_filters: strings(c.rating_filters),
    tag_ids: strings(c.tag_ids),
    ...(typeof c.returner === 'boolean' && { returner: c.returner }),
    interview_answer_filters: (c.interview_answer_filters ?? []).map(
      ({ values, ...f }) => ({
        ...f,
        ...(values !== undefined && { values: strings(values) }),
      })
    ),
    score_filters: (c.score_filters ?? []).map(({ section_ids, ...f }) => ({
      ...f,
      ...(section_ids && { section_ids: strings(section_ids) }),
    })),
  }
}

const hasBound = (f: { min?: number; max?: number }) =>
  f.min !== undefined || f.max !== undefined

// The saved shape: a kanban's group_by among its columns, no half-filled filter rows.
export function toSavedConfig(c: ViewConfig): Config {
  const kanban = c.layout === 'kanban' && !!c.group_by
  const columns =
    kanban && !c.columns.includes(c.group_by!)
      ? [c.group_by!, ...c.columns]
      : c.columns
  const answers = c.answer_filters.filter((f) =>
    Array.isArray(f.values) ? f.values.length > 0 : !!f.values
  )
  const interview = c.interview_answer_filters.filter(
    (f) => (f.values?.length ?? 0) > 0 || hasBound(f)
  )
  const scores = c.score_filters.filter(hasBound)
  return {
    layout: kanban ? 'kanban' : 'table',
    ...(columns.length > 0 && { columns: columns.slice(0, MAX_COLUMNS) }),
    ...(kanban && { group_by: c.group_by }),
    ...(c.sort && { sort: c.sort }),
    ...(answers.length > 0 && { answer_filters: answers }),
    ...(c.rating_filters.length > 0 && { rating_filters: c.rating_filters }),
    ...(c.tag_ids.length > 0 && { tag_ids: c.tag_ids }),
    ...(c.returner !== undefined && { returner: c.returner }),
    ...(interview.length > 0 && { interview_answer_filters: interview }),
    ...(scores.length > 0 && { score_filters: scores }),
  }
}

// The applicant-list params for a view. Columns a blind lead can't see come back in locked_columns.
export function buildViewRequest(c: ViewConfig) {
  const columns = toSavedConfig(c).columns ?? []
  return {
    ...(columns.length > 0 && { columns: columns.join(',') }),
    ...(c.sort && { sort: c.sort }),
    ...(c.answer_filters.length > 0 && { answer_filters: c.answer_filters }),
    ...(c.rating_filters.length > 0 && {
      rating_filters: c.rating_filters.join(','),
    }),
    ...(c.tag_ids.length > 0 && { tag_ids: c.tag_ids.join(',') }),
    ...(c.returner !== undefined && { returner: c.returner }),
    ...(c.interview_answer_filters.length > 0 && {
      interview_answer_filters: c.interview_answer_filters,
    }),
    ...(c.score_filters.length > 0 && { score_filters: c.score_filters }),
  }
}

// Swaps the board's grouping field in place, so the old one doesn't linger as a card detail.
export function withGroupBy(c: ViewConfig, key: string): ViewConfig {
  const old = c.group_by
  const replaced = c.columns.map((k) => (k === old ? key : k))
  const columns = replaced.includes(key) ? replaced : [key, ...replaced]
  return { ...c, group_by: key, columns: [...new Set(columns)] }
}

export const badRange = (f: { min?: number; max?: number }) =>
  f.min !== undefined && f.max !== undefined && f.min > f.max

// The backend rejects a filter whose min is above its max.
export function hasBadRange(c: ViewConfig) {
  return [...c.interview_answer_filters, ...c.score_filters].some(badRange)
}

// Just the filters, for counting matches without computing any columns.
export function buildFilterRequest(c: ViewConfig) {
  const req = buildViewRequest(c)
  delete req.columns
  delete req.sort
  return req
}
