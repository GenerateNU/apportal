import type {
  InterviewQuestion,
  InterviewSection,
  Question,
} from '@/lib/api/types'
import { RATING_LABEL } from '@/lib/interview-ratings'
import { parseSort, type ViewConfig } from './config'
import type { FieldOption } from './fields'

const GONE = 'Deleted question'
const CHOICE = ['multiple_choice', 'checkbox', 'dropdown', 'score']

// One filter as the applicants page's chips read: field, operator, value.
export interface FilterSummary {
  field: string
  op: string
  value: string
}

function range(field: string, min?: number, max?: number): FilterSummary {
  if (min !== undefined && max !== undefined) {
    return min === max
      ? { field, op: 'is', value: String(min) }
      : { field, op: 'between', value: `${min} – ${max}` }
  }
  return min !== undefined
    ? { field, op: 'at least', value: String(min) }
    : { field, op: 'at most', value: String(max) }
}

function oneOf(field: string, v: unknown): FilterSummary {
  const list = Array.isArray(v) ? v.map(String) : v == null ? [] : [String(v)]
  return {
    field,
    op: list.length > 1 ? 'is one of' : 'is',
    value: list.join(', '),
  }
}

const contains = (field: string, v: unknown): FilterSummary => ({
  field,
  op: 'contains',
  value: Array.isArray(v) ? v.join(', ') : String(v ?? ''),
})

export function describeFilters(
  c: ViewConfig,
  {
    interviewQuestions,
    questions,
    sections,
    tags,
  }: {
    interviewQuestions: InterviewQuestion[]
    questions: Question[]
    sections: InterviewSection[]
    tags: { id: string; name: string }[]
  }
): FilterSummary[] {
  const out: FilterSummary[] = []
  if (c.rating_filters.length > 0) {
    out.push(
      oneOf(
        'Rating',
        c.rating_filters.map(
          (r) => RATING_LABEL[r as keyof typeof RATING_LABEL] ?? r
        )
      )
    )
  }
  for (const f of c.score_filters) {
    const names = (f.section_ids ?? []).map(
      (id) => sections.find((s) => s.id === id)?.name ?? 'Deleted section'
    )
    const what = names.length > 0 ? names.join(' + ') : 'Interview score'
    out.push(range(`${what} ${f.average ? 'avg' : 'total'}`, f.min, f.max))
  }
  for (const f of c.interview_answer_filters) {
    const q = interviewQuestions.find((x) => x.id === f.question_id)
    const name = q?.question_text ?? GONE
    if (f.min !== undefined || f.max !== undefined) {
      out.push(range(name, f.min, f.max))
    } else if (q && !CHOICE.includes(q.question_type)) {
      out.push(contains(name, f.values))
    } else {
      out.push(oneOf(name, f.values))
    }
  }
  for (const f of c.answer_filters) {
    const ids = [f.question_id, ...(f.question_ids ?? [])]
    const name =
      questions.find((q) => ids.includes(q.id))?.question_text ?? GONE
    out.push(
      typeof f.values === 'string'
        ? contains(name, f.values)
        : oneOf(name, f.values)
    )
  }
  if (c.tag_ids.length > 0) {
    out.push(
      oneOf(
        'Tag',
        c.tag_ids.map(
          (id) => tags.find((t) => t.id === id)?.name ?? 'Deleted tag'
        )
      )
    )
  }
  if (c.returner !== undefined) {
    out.push({
      field: 'Returner',
      op: 'is',
      value: c.returner ? 'Returner' : 'First-time',
    })
  }
  return out
}

export interface LayoutSummary {
  groupBy?: string
  sort?: { field: string; desc: boolean }
}

// What a board groups by and the order cards or rows come in, as field labels.
export function describeLayout(
  c: ViewConfig,
  catalog: FieldOption[]
): LayoutSummary {
  const label = (k: string) => catalog.find((f) => f.key === k)?.label ?? k
  const sort = parseSort(c.sort)
  return {
    ...(c.layout === 'kanban' && c.group_by && { groupBy: label(c.group_by) }),
    ...(sort && { sort: { field: label(sort.key), desc: sort.desc } }),
  }
}
