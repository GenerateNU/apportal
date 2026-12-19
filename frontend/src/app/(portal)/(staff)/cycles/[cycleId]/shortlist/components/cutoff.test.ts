import { describe, expect, it } from 'vitest'
import type { ReviewRankingEntry } from '@/generated/model/reviewRankingEntry'
import { laneView, previewEntries } from './cutoff'

const entry = (
  id: string,
  scores: { option: string; score: number; above?: boolean }[]
): ReviewRankingEntry => ({
  application_id: id,
  stage: 'lead_review',
  review_count: scores.length,
  above_cutoff: false,
  included: false,
  reviews_complete: true,
  option_scores: scores.map((s, i) => ({
    option: s.option,
    review_count: 1,
    normalized_score: s.score,
    rank: i + 1,
    above_cutoff: !!s.above,
  })),
})

describe('laneView', () => {
  const entries = [
    entry('a', [
      { option: 'EE', score: 1.2 },
      { option: 'FW', score: -1, above: true },
    ]),
    entry('b', [{ option: 'EE', score: 0.4 }]),
    entry('c', [{ option: 'FW', score: 0.9 }]),
  ]

  it('keeps only the option’s applicants, with its score', () => {
    const rows = laneView(entries, 'EE')
    expect(rows.map((r) => r.application_id)).toEqual(['a', 'b'])
    expect(rows[0].normalized_score).toBe(1.2)
  })

  it('keeps someone who passes elsewhere in, whatever this cutoff says', () => {
    const rows = previewEntries(laneView(entries, 'EE'), {
      mode: 'min_score',
      value: 5,
    })
    expect(rows.find((r) => r.application_id === 'a')?.included).toBe(true)
    expect(rows.find((r) => r.application_id === 'b')?.included).toBe(false)
  })
})
