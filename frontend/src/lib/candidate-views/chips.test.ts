import { describe, expect, it } from 'vitest'
import type { Question } from '@/lib/api/types'
import { chipsFromFilters, filtersFromParams } from './chips'

const questions = [
  { id: 'year', question_text: 'Year', question_type: 'dropdown' },
] as Question[]
const tags = [{ id: 't1', name: 'Strong' }]

describe('chipsFromFilters', () => {
  it('shows saved filters as chips', () => {
    const chips = chipsFromFilters(
      {
        answer_filters: [
          { question_id: 'year', question_type: 'dropdown', values: ['2nd'] },
          { question_id: 'gone', question_type: 'dropdown', values: ['x'] },
        ],
        rating_filters: ['must_hire'],
        tag_ids: ['t1', 'deleted'],
        returner: false,
      },
      { questions, tags }
    )
    expect(chips.map((c) => [c.special ?? c.question_text, c.values])).toEqual([
      ['Year', ['2nd']],
      ['rating', ['Must hire']],
      ['tag', ['Strong']],
      ['returner', ['First-time']],
    ])
  })
})

describe('filtersFromParams', () => {
  it("splits paramsFor's lists back out", () => {
    expect(
      filtersFromParams({
        answer_filters: [
          {
            question_id: 'year',
            question_ids: [],
            question_type: 'dropdown',
            values: ['2nd'],
          },
        ],
        rating_filters: 'great,must_hire',
        tag_ids: 't1',
      })
    ).toEqual({
      answer_filters: [
        { question_id: 'year', question_type: 'dropdown', values: ['2nd'] },
      ],
      rating_filters: ['great', 'must_hire'],
      tag_ids: ['t1'],
      returner: undefined,
    })
  })
})
