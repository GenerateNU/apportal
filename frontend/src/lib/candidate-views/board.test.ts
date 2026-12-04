import { describe, expect, it } from 'vitest'
import { NO_VALUE, groupApplicants } from './board'

const lanes = (l: ReturnType<typeof groupApplicants>) =>
  l.map((x) => [x.key, x.appIds])

describe('groupApplicants', () => {
  it('keeps known lanes in order, even empty ones', () => {
    const out = groupApplicants({
      appIds: ['a', 'b'],
      columns: { a: { rating: 'great' }, b: { rating: 'great' } },
      groupBy: 'rating',
      options: [
        { key: 'must_hire', label: 'Must hire' },
        { key: 'great', label: 'Great' },
      ],
    })
    expect(lanes(out)).toEqual([
      ['must_hire', []],
      ['great', ['a', 'b']],
    ])
  })

  it('adds unknown values in numeric order, then No value if anyone has none', () => {
    const out = groupApplicants({
      appIds: ['a', 'b', 'c'],
      columns: { a: { teams_count: 10 }, b: { teams_count: 2 }, c: {} },
      groupBy: 'teams_count',
    })
    expect(lanes(out)).toEqual([
      ['2', ['b']],
      ['10', ['a']],
      [NO_VALUE, ['c']],
    ])
  })

  it('puts a multi-answer applicant in every lane they picked', () => {
    const out = groupApplicants({
      appIds: ['a'],
      columns: { a: { 'answer:q': ['X', 'Y'] } },
      groupBy: 'answer:q',
    })
    expect(lanes(out)).toEqual([
      ['X', ['a']],
      ['Y', ['a']],
    ])
  })
})
