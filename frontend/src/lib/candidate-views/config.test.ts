import { describe, expect, it } from 'vitest'
import {
  DEFAULT_VIEW_CONFIG,
  buildFilterRequest,
  buildViewRequest,
  formatSort,
  hasBadRange,
  parseSort,
  parseViewConfig,
  toSavedConfig,
  withGroupBy,
  type ViewConfig,
} from './config'

const view = (over: Partial<ViewConfig>): ViewConfig => ({
  ...DEFAULT_VIEW_CONFIG,
  ...over,
})

describe('parseViewConfig', () => {
  it('fills in the lists the backend leaves out', () => {
    expect(parseViewConfig({ layout: 'table' })).toEqual({
      layout: 'table',
      columns: [],
      answer_filters: [],
      rating_filters: [],
      tag_ids: [],
      interview_answer_filters: [],
      score_filters: [],
    })
    expect(parseViewConfig(undefined)).toEqual(DEFAULT_VIEW_CONFIG)
  })

  it('keeps what was saved', () => {
    const c = parseViewConfig({
      layout: 'kanban',
      columns: ['rating', 'score_avg:s1'],
      group_by: 'rating',
      sort: 'score_avg:s1:desc',
      returner: false,
      interview_answer_filters: [{ question_id: 'q', values: ['A'] }],
    })
    expect(c).toMatchObject({
      layout: 'kanban',
      group_by: 'rating',
      sort: 'score_avg:s1:desc',
      returner: false,
      interview_answer_filters: [{ question_id: 'q', values: ['A'] }],
    })
  })
})

describe('sort', () => {
  it('splits and joins the direction', () => {
    expect(parseSort('score_avg:total:desc')).toEqual({
      key: 'score_avg:total',
      desc: true,
    })
    expect(parseSort('name')).toEqual({ key: 'name', desc: false })
    expect(parseSort(undefined)).toBeNull()
    expect(formatSort('rating', false)).toBe('rating:asc')
  })
})

describe('toSavedConfig', () => {
  it("puts a kanban's group_by among its columns", () => {
    expect(
      toSavedConfig(view({ columns: ['score_avg:s1'], group_by: 'rating' }))
    ).toEqual({
      layout: 'kanban',
      columns: ['rating', 'score_avg:s1'],
      group_by: 'rating',
    })
  })

  it('drops group_by from a table', () => {
    const saved = toSavedConfig(view({ layout: 'table', group_by: 'rating' }))
    expect(saved).toEqual({ layout: 'table', columns: ['rating'] })
  })

  it('drops half-filled filter rows', () => {
    const saved = toSavedConfig(
      view({
        interview_answer_filters: [
          { question_id: 'a' },
          { question_id: 'b', values: [] },
          { question_id: 'c', values: ['X'] },
          { question_id: 'd', min: 3 },
        ],
        score_filters: [{ average: true }, { min: 6 }],
        answer_filters: [
          { question_id: 'y', question_type: 'dropdown', values: [] },
          { question_id: 'w', question_type: 'long_answer', values: '' },
          { question_id: 'z', question_type: 'dropdown', values: ['2nd'] },
        ],
      })
    )
    expect(saved.answer_filters).toEqual([
      { question_id: 'z', question_type: 'dropdown', values: ['2nd'] },
    ])
    expect(saved.interview_answer_filters).toEqual([
      { question_id: 'c', values: ['X'] },
      { question_id: 'd', min: 3 },
    ])
    expect(saved.score_filters).toEqual([{ min: 6 }])
  })
})

describe('buildViewRequest', () => {
  it('sends lists as the applicant list takes them', () => {
    expect(
      buildViewRequest(
        view({
          columns: ['score_avg:s1'],
          group_by: 'rating',
          sort: 'score_avg:s1:desc',
          rating_filters: ['great', 'must_hire'],
          tag_ids: ['t1'],
          returner: true,
          score_filters: [{ min: 4, average: true }],
        })
      )
    ).toEqual({
      columns: 'rating,score_avg:s1',
      sort: 'score_avg:s1:desc',
      rating_filters: 'great,must_hire',
      tag_ids: 't1',
      returner: true,
      score_filters: [{ min: 4, average: true }],
    })
  })
})

describe('withGroupBy', () => {
  it('replaces the old grouping field rather than keeping it as a detail', () => {
    const c = withGroupBy(
      view({ columns: ['score_avg:s1', 'rating'], group_by: 'rating' }),
      'interview_answer:track'
    )
    expect(c.group_by).toBe('interview_answer:track')
    expect(c.columns).toEqual(['score_avg:s1', 'interview_answer:track'])
  })

  it('reuses a field already on the cards instead of duplicating it', () => {
    const c = withGroupBy(
      view({ columns: ['rating', 'teams_count'], group_by: 'rating' }),
      'teams_count'
    )
    expect(c.columns).toEqual(['teams_count'])
  })

  it('adds the field when there was no grouping yet', () => {
    const c = withGroupBy(
      view({ layout: 'table', columns: ['rating'], group_by: undefined }),
      'teams_count'
    )
    expect(c.columns).toEqual(['teams_count', 'rating'])
  })
})

describe('hasBadRange', () => {
  it('flags a min above its max', () => {
    expect(hasBadRange(view({ score_filters: [{ min: 5, max: 3 }] }))).toBe(
      true
    )
    expect(
      hasBadRange(
        view({
          interview_answer_filters: [{ question_id: 'q', min: 2, max: 2 }],
        })
      )
    ).toBe(false)
  })
})

describe('buildFilterRequest', () => {
  it('keeps the filters and drops columns and sort', () => {
    expect(
      buildFilterRequest(
        view({ sort: 'rating:desc', rating_filters: ['great'] })
      )
    ).toEqual({ rating_filters: 'great' })
  })
})
