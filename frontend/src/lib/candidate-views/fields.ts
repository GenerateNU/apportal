import type { ColumnOption } from '@/generated/model'
import type { InterviewQuestion, Question } from '@/lib/api/types'
import { RATING_LABEL, RATING_OPTIONS } from '@/lib/interview-ratings'
import type { LaneOption } from './board'

export interface FieldOption {
  key: string
  kind: ColumnOption['kind'] | 'name' | 'submitted_at'
  label: string
  group: 'Interview' | 'Application' | 'Teams' | 'Applicant'
  groupable: boolean
  // name and submitted_at can sort a view but aren't columns.
  showable: boolean
  // A kanban's lanes, in order, before any data loads.
  options?: LaneOption[]
  // Low-to-high values (a score scale, a count), so lanes are shaded as a scale.
  ordinal?: boolean
}

const CHOICE = ['multiple_choice', 'checkbox', 'dropdown']
const UNREADABLE = ['file', 'url_or_file']

const labelled = (values: string[]): LaneOption[] =>
  values.map((v) => ({ key: v, label: v }))

function answerOptions(
  q:
    | {
        question_type: string
        options?: string[] | null
        score_min?: number | null
        score_max?: number | null
      }
    | undefined
): LaneOption[] | undefined {
  if (!q) return undefined
  if (q.question_type === 'score') {
    const lo = q.score_min ?? 0
    const hi = Math.max(q.score_max ?? lo, lo)
    return labelled(
      Array.from({ length: hi - lo + 1 }, (_, i) => String(lo + i))
    )
  }
  return CHOICE.includes(q.question_type)
    ? labelled(q.options ?? [])
    : undefined
}

function describe(
  o: ColumnOption,
  interviewQuestions: InterviewQuestion[],
  questions: Question[]
): FieldOption {
  const base = {
    key: o.key,
    kind: o.kind,
    groupable: o.groupable,
    showable: true,
  }
  const ref = o.key.slice(o.key.indexOf(':') + 1)
  switch (o.kind) {
    case 'rating':
      return {
        ...base,
        label: 'Interview rating',
        group: 'Interview',
        // Best first, so the strongest candidates sit on the left.
        options: [...RATING_OPTIONS]
          .reverse()
          .map((r) => ({ key: r.value, label: r.label })),
      }
    case 'score_avg':
    case 'score_total': {
      const what = o.kind === 'score_avg' ? 'avg' : 'total'
      const name = ref === 'total' ? 'Interview score' : o.label
      return { ...base, label: `${name} ${what}`, group: 'Interview' }
    }
    case 'interview_answer':
      return {
        ...base,
        label: o.label,
        group: 'Interview',
        ordinal: o.question_type === 'score',
        options: answerOptions(interviewQuestions.find((q) => q.id === ref)),
      }
    case 'answer':
      return {
        ...base,
        label: o.label,
        group: 'Application',
        ordinal: o.question_type === 'score',
        options: answerOptions(questions.find((q) => q.id === ref)),
      }
    case 'teams_count':
      return {
        ...base,
        label: 'Teams interested',
        group: 'Teams',
        ordinal: true,
      }
    case 'team_rank':
      return { ...base, label: `${o.label} rank`, group: 'Teams' }
  }
}

// What a position's views can show, sort and group by, from GET /candidate-view-columns.
export function buildFieldCatalog({
  columns,
  interviewQuestions,
  questions,
}: {
  columns: ColumnOption[]
  interviewQuestions: InterviewQuestion[]
  questions: Question[]
}): FieldOption[] {
  return [
    ...columns
      .filter((o) => !UNREADABLE.includes(o.question_type ?? ''))
      .map((o) => describe(o, interviewQuestions, questions)),
    {
      key: 'name',
      kind: 'name',
      label: 'Name',
      group: 'Applicant',
      groupable: false,
      showable: false,
    },
    {
      key: 'submitted_at',
      kind: 'submitted_at',
      label: 'Submitted',
      group: 'Applicant',
      groupable: false,
      showable: false,
    },
  ]
}

const EMPTY = '—'

export function formatFieldValue(f: FieldOption, value: unknown): string {
  if (value == null || value === '') return EMPTY
  if (f.kind === 'rating') {
    return RATING_LABEL[value as keyof typeof RATING_LABEL] ?? String(value)
  }
  if (f.kind === 'team_rank') return `#${value}`
  if (Array.isArray(value)) return value.map(String).join(', ') || EMPTY
  if (typeof value === 'number') {
    return Number.isInteger(value) ? String(value) : value.toFixed(1)
  }
  return String(value)
}
