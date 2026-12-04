import type {
  InterviewQuestion,
  InterviewSection,
  Question,
} from '@/lib/api/types'
import type { ViewFilters } from './config'

export const CHOICE_TYPES = ['multiple_choice', 'checkbox', 'dropdown']
const UNREADABLE = ['url', 'file', 'url_or_file']

// Something a view can filter on, as the "Add filter" list offers it.
export type FilterTarget =
  | {
      id: 'rating' | 'tags' | 'returner'
      kind: 'rating' | 'tags' | 'returner'
      label: string
      group: string
    }
  | {
      id: string
      kind: 'answer'
      label: string
      group: string
      question: Question
    }
  | {
      id: string
      kind: 'interview'
      label: string
      group: string
      question: InterviewQuestion
    }
  | {
      id: string
      kind: 'score'
      label: string
      group: string
      sectionId?: string
    }

export function buildFilterTargets({
  interviewQuestions,
  questions,
  sections,
  hasTags,
}: {
  interviewQuestions: InterviewQuestion[]
  questions: Question[]
  sections: InterviewSection[]
  hasTags: boolean
}): FilterTarget[] {
  const readable = <T extends { question_type: string }>(q: T) =>
    !UNREADABLE.includes(q.question_type)
  return [
    {
      id: 'rating',
      kind: 'rating',
      label: 'Interview rating',
      group: 'Interview',
    },
    ...interviewQuestions.filter(readable).map((q) => ({
      id: `interview:${q.id}`,
      kind: 'interview' as const,
      label: q.question_text,
      group: 'Interview',
      question: q,
    })),
    {
      id: 'score:total',
      kind: 'score',
      label: 'Whole interview score',
      group: 'Interview scores',
    },
    ...sections.map((s) => ({
      id: `score:${s.id}`,
      kind: 'score' as const,
      label: `${s.name} score`,
      group: 'Interview scores',
      sectionId: s.id,
    })),
    ...questions.filter(readable).map((q) => ({
      id: `answer:${q.id}`,
      kind: 'answer' as const,
      label: q.question_text,
      group: 'Application',
      question: q,
    })),
    ...(hasTags
      ? [
          {
            id: 'tags',
            kind: 'tags',
            label: 'Tags',
            group: 'Applicant',
          } as const,
        ]
      : []),
    { id: 'returner', kind: 'returner', label: 'Returner', group: 'Applicant' },
  ]
}

// Already filtered on, so the list greys it out. Scores can repeat, e.g. two ranges.
export function targetInUse(
  v: ViewFilters,
  t: FilterTarget,
  pending: ReadonlySet<string>
) {
  switch (t.kind) {
    case 'rating':
      return pending.has(t.id) || v.rating_filters.length > 0
    case 'tags':
      return pending.has(t.id) || v.tag_ids.length > 0
    case 'returner':
      return pending.has(t.id) || v.returner !== undefined
    case 'answer':
      return v.answer_filters.some((f) => f.question_id === t.question.id)
    case 'interview':
      return v.interview_answer_filters.some(
        (f) => f.question_id === t.question.id
      )
    case 'score':
      return false
  }
}

// An empty filter row for the target; rating, tags and returner rows are tracked as pending instead.
export function addFilter(v: ViewFilters, t: FilterTarget): ViewFilters {
  switch (t.kind) {
    case 'answer': {
      const choice = CHOICE_TYPES.includes(t.question.question_type)
      return {
        ...v,
        answer_filters: [
          ...v.answer_filters,
          {
            question_id: t.question.id,
            question_type: t.question.question_type,
            values: choice ? [] : '',
          },
        ],
      }
    }
    case 'interview':
      return {
        ...v,
        interview_answer_filters: [
          ...v.interview_answer_filters,
          t.question.question_type === 'score'
            ? { question_id: t.question.id }
            : { question_id: t.question.id, values: [] },
        ],
      }
    case 'score':
      return {
        ...v,
        score_filters: [
          ...v.score_filters,
          {
            ...(t.sectionId && { section_ids: [t.sectionId] }),
            average: true,
          },
        ],
      }
    default:
      return v
  }
}
