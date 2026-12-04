import type {
  InterviewQuestion,
  InterviewSection,
  Question,
} from '@/lib/api/types'
import { RATING_LABEL } from '@/lib/interview-ratings'
import { parseSort, type ViewConfig } from './config'
import type { FieldOption } from './fields'

const GONE = 'Deleted question'

function range(min?: number, max?: number) {
  if (min !== undefined && max !== undefined) {
    return min === max ? `is ${min}` : `between ${min} and ${max}`
  }
  return min !== undefined ? `at least ${min}` : `at most ${max}`
}

function values(v: unknown, joiner: string) {
  const list = Array.isArray(v) ? v.map(String) : v == null ? [] : [String(v)]
  return list.join(joiner)
}

// A saved view's filters in plain words, one entry per filter.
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
): string[] {
  const out: string[] = []
  if (c.rating_filters.length > 0) {
    const labels = c.rating_filters.map(
      (r) => RATING_LABEL[r as keyof typeof RATING_LABEL] ?? r
    )
    out.push(`Rating: ${labels.join(' or ')}`)
  }
  for (const f of c.score_filters) {
    const names = (f.section_ids ?? []).map(
      (id) => sections.find((s) => s.id === id)?.name ?? 'Deleted section'
    )
    const what = names.length > 0 ? names.join(' + ') : 'Interview score'
    out.push(`${what} ${f.average ? 'avg' : 'total'} ${range(f.min, f.max)}`)
  }
  for (const f of c.interview_answer_filters) {
    const q = interviewQuestions.find((x) => x.id === f.question_id)
    const name = q?.question_text ?? GONE
    if (f.min !== undefined || f.max !== undefined) {
      out.push(`${name} ${range(f.min, f.max)}`)
    } else if (
      q &&
      !['multiple_choice', 'checkbox', 'dropdown', 'score'].includes(
        q.question_type
      )
    ) {
      out.push(`${name} contains “${values(f.values, '')}”`)
    } else {
      out.push(`${name}: ${values(f.values, ' or ')}`)
    }
  }
  for (const f of c.answer_filters) {
    const ids = [f.question_id, ...(f.question_ids ?? [])]
    const name =
      questions.find((q) => ids.includes(q.id))?.question_text ?? GONE
    out.push(
      typeof f.values === 'string'
        ? `${name} contains “${f.values}”`
        : `${name}: ${values(f.values, ' or ')}`
    )
  }
  if (c.tag_ids.length > 0) {
    const names = c.tag_ids.map(
      (id) => tags.find((t) => t.id === id)?.name ?? 'Deleted tag'
    )
    out.push(`Tagged ${names.join(' or ')}`)
  }
  if (c.returner !== undefined) {
    out.push(c.returner ? 'Returners only' : 'First-time only')
  }
  return out
}

// How the view lays people out: what the board groups by, and the order.
export function describeLayout(
  c: ViewConfig,
  catalog: FieldOption[]
): string[] {
  const label = (k: string) => catalog.find((f) => f.key === k)?.label ?? k
  const out: string[] = []
  if (c.layout === 'kanban' && c.group_by)
    out.push(`Grouped by ${label(c.group_by)}`)
  const sort = parseSort(c.sort)
  if (sort) {
    out.push(
      `Sorted by ${label(sort.key)}, ${sort.desc ? 'highest' : 'lowest'} first`
    )
  }
  return out
}
