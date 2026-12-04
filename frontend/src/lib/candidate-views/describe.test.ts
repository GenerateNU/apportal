import { describe, expect, it } from 'vitest'
import type {
  InterviewQuestion,
  InterviewSection,
  Question,
} from '@/lib/api/types'
import { DEFAULT_VIEW_CONFIG, type ViewConfig } from './config'
import { describeFilters, describeLayout } from './describe'
import type { FieldOption } from './fields'

const ctx = {
  interviewQuestions: [
    { id: 'track', question_text: 'Track', question_type: 'multiple_choice' },
    { id: 'vis', question_text: 'Visual design', question_type: 'score' },
    { id: 'notes', question_text: 'Notes', question_type: 'long_answer' },
  ] as InterviewQuestion[],
  questions: [{ id: 'year', question_text: 'Year' }] as Question[],
  sections: [{ id: 's1', name: 'Craft' }] as InterviewSection[],
  tags: [{ id: 't1', name: 'Strong' }],
}
const view = (over: Partial<ViewConfig>): ViewConfig => ({
  ...DEFAULT_VIEW_CONFIG,
  ...over,
})

describe('describeFilters', () => {
  it('says nothing for a view with no filters', () => {
    expect(describeFilters(view({}), ctx)).toEqual([])
  })

  it('puts every kind of filter in plain words', () => {
    expect(
      describeFilters(
        view({
          rating_filters: ['must_hire', 'great'],
          score_filters: [
            { section_ids: ['s1'], min: 4, average: true },
            { max: 20 },
          ],
          interview_answer_filters: [
            { question_id: 'track', values: ['Research', 'Visual'] },
            { question_id: 'vis', min: 3, max: 5 },
            { question_id: 'notes', values: ['portfolio'] },
            { question_id: 'gone', values: ['x'] },
          ],
          answer_filters: [
            { question_id: 'year', question_type: 'dropdown', values: ['2nd'] },
          ],
          tag_ids: ['t1'],
          returner: false,
        }),
        ctx
      )
    ).toEqual([
      { field: 'Rating', op: 'is one of', value: 'Must hire, Great hire' },
      { field: 'Craft avg', op: 'at least', value: '4' },
      { field: 'Interview score total', op: 'at most', value: '20' },
      { field: 'Track', op: 'is one of', value: 'Research, Visual' },
      { field: 'Visual design', op: 'between', value: '3 – 5' },
      { field: 'Notes', op: 'contains', value: 'portfolio' },
      { field: 'Deleted question', op: 'is', value: 'x' },
      { field: 'Year', op: 'is', value: '2nd' },
      { field: 'Tag', op: 'is', value: 'Strong' },
      { field: 'Returner', op: 'is', value: 'First-time' },
    ])
  })
})

describe('describeLayout', () => {
  const catalog = [
    { key: 'rating', label: 'Interview rating' },
    { key: 'score_avg:s1', label: 'Craft avg' },
  ] as FieldOption[]

  it('names the grouping and the order', () => {
    expect(
      describeLayout(
        view({ group_by: 'rating', sort: 'score_avg:s1:desc' }),
        catalog
      )
    ).toEqual({
      groupBy: 'Interview rating',
      sort: { field: 'Craft avg', desc: true },
    })
    expect(
      describeLayout(
        view({ layout: 'table', sort: 'score_avg:s1:asc' }),
        catalog
      )
    ).toEqual({ sort: { field: 'Craft avg', desc: false } })
  })
})
