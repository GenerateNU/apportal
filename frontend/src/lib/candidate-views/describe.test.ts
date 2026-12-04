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
      'Rating: Must hire or Great hire',
      'Craft avg at least 4',
      'Interview score total at most 20',
      'Track: Research or Visual',
      'Visual design between 3 and 5',
      'Notes contains “portfolio”',
      'Deleted question: x',
      'Year: 2nd',
      'Tagged Strong',
      'First-time only',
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
    ).toEqual([
      'Grouped by Interview rating',
      'Sorted by Craft avg, highest first',
    ])
    expect(
      describeLayout(
        view({ layout: 'table', sort: 'score_avg:s1:asc' }),
        catalog
      )
    ).toEqual(['Sorted by Craft avg, lowest first'])
  })
})
