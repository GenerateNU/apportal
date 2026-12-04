import {
  FIRST_TIME_OPTION,
  RETURNER_OPTION,
  specialFilter,
  type AnswerFilter,
} from '@/app/(portal)/(staff)/cycles/[cycleId]/applicants/components/FilterButton'
import type { AnswerFilterParam, Question } from '@/lib/api/types'
import { RATING_OPTIONS } from '@/lib/interview-ratings'
import type { ViewFilters } from './config'

type ChipFilters = Pick<
  ViewFilters,
  'answer_filters' | 'rating_filters' | 'tag_ids' | 'returner'
>

// A saved view's filters as the filter chips show them. An answer filter whose question is gone is dropped.
export function chipsFromFilters(
  f: ChipFilters,
  {
    questions,
    tags,
  }: { questions: Question[]; tags: { id: string; name: string }[] }
): AnswerFilter[] {
  const chips: AnswerFilter[] = []
  for (const a of f.answer_filters) {
    const ids = [a.question_id, ...(a.question_ids ?? [])].filter(Boolean)
    const q = questions.find((x) => ids.includes(x.id))
    if (!q) continue
    chips.push({
      question_id: q.id,
      question_text: q.question_text,
      question_type: q.question_type,
      values: a.values as AnswerFilter['values'],
    })
  }
  const ratings = f.rating_filters
    .map((v) => RATING_OPTIONS.find((r) => r.value === v)?.label)
    .filter((x): x is string => !!x)
  if (ratings.length > 0) chips.push(specialFilter('rating', ratings))
  const tagNames = f.tag_ids
    .map((id) => tags.find((t) => t.id === id)?.name)
    .filter((x): x is string => !!x)
  if (tagNames.length > 0) chips.push(specialFilter('tag', tagNames))
  if (f.returner !== undefined) {
    chips.push(
      specialFilter('returner', [
        f.returner ? RETURNER_OPTION : FIRST_TIME_OPTION,
      ])
    )
  }
  return chips
}

const csv = (s: string | undefined) => (s ? s.split(',') : [])

// The other way, from what useApplicationFilters' paramsFor makes of the chips.
export function filtersFromParams(p: {
  answer_filters?: AnswerFilterParam[]
  rating_filters?: string
  tag_ids?: string
  returner?: boolean
}): ChipFilters {
  return {
    answer_filters: (p.answer_filters ?? []).map(({ question_ids, ...a }) => ({
      ...a,
      ...(question_ids?.length && { question_ids }),
    })),
    rating_filters: csv(p.rating_filters),
    tag_ids: csv(p.tag_ids),
    returner: p.returner,
  }
}
