import { describe, expect, it } from 'vitest'
import type { ColumnOption } from '@/generated/model'
import type { InterviewQuestion, Question } from '@/lib/api/types'
import { buildFieldCatalog, formatFieldValue } from './fields'

const col = (o: Partial<ColumnOption> & Pick<ColumnOption, 'key' | 'kind'>) =>
  ({ label: 'L', groupable: false, ...o }) as ColumnOption

const catalog = buildFieldCatalog({
  columns: [
    col({ key: 'rating', kind: 'rating', groupable: true }),
    col({ key: 'teams_count', kind: 'teams_count', groupable: true }),
    col({ key: 'score_avg:total', kind: 'score_avg', label: 'Whole form' }),
    col({ key: 'score_total:s1', kind: 'score_total', label: 'Craft' }),
    col({
      key: 'interview_answer:track',
      kind: 'interview_answer',
      label: 'Track',
      question_type: 'multiple_choice',
      groupable: true,
    }),
    col({
      key: 'interview_answer:vis',
      kind: 'interview_answer',
      label: 'Visual',
      question_type: 'score',
      groupable: true,
    }),
    col({
      key: 'answer:resume',
      kind: 'answer',
      question_type: 'file',
    }),
    col({ key: 'team_rank:l1', kind: 'team_rank', label: 'Atlas' }),
  ],
  interviewQuestions: [
    {
      id: 'track',
      question_type: 'multiple_choice',
      options: ['Design', 'Research'],
    },
    { id: 'vis', question_type: 'score', score_min: 1, score_max: 3 },
  ] as InterviewQuestion[],
  questions: [] as Question[],
})
const by = (k: string) => catalog.find((f) => f.key === k)!

describe('buildFieldCatalog', () => {
  it('labels each column the backend offers', () => {
    expect(catalog.map((f) => [f.key, f.label])).toEqual([
      ['rating', 'Interview rating'],
      ['teams_count', 'Teams interested'],
      ['score_avg:total', 'Interview score avg'],
      ['score_total:s1', 'Craft total'],
      ['interview_answer:track', 'Track'],
      ['interview_answer:vis', 'Visual'],
      ['team_rank:l1', 'Atlas rank'],
      ['name', 'Name'],
      ['submitted_at', 'Submitted'],
    ])
  })

  it('knows the lanes a groupable field has', () => {
    expect(by('interview_answer:track').options?.map((o) => o.key)).toEqual([
      'Design',
      'Research',
    ])
    expect(by('interview_answer:vis').options?.map((o) => o.key)).toEqual([
      '1',
      '2',
      '3',
    ])
    expect(by('rating').options?.[0]).toEqual({
      key: 'must_hire',
      label: 'Must hire',
    })
    expect(by('name')).toMatchObject({ showable: false, groupable: false })
  })
})

describe('formatFieldValue', () => {
  it('formats each kind of value', () => {
    expect(formatFieldValue(by('rating'), 'must_hire')).toBe('Must hire')
    expect(formatFieldValue(by('score_avg:total'), 2.3333)).toBe('2.3')
    expect(formatFieldValue(by('interview_answer:track'), ['A', 'B'])).toBe(
      'A, B'
    )
    expect(formatFieldValue(by('team_rank:l1'), 2)).toBe('#2')
    expect(formatFieldValue(by('teams_count'), undefined)).toBe('—')
  })
})
