import { describe, expect, it } from 'vitest'
import { NO_VALUE, type Lane } from './board'
import { NEUTRAL, RATING_TONES, laneTones } from './colors'
import type { FieldOption } from './fields'

const lanes = (...keys: string[]): Lane[] =>
  keys.map((key) => ({ key, label: key, appIds: [] }))
const field = (over: Partial<FieldOption>) =>
  ({ key: 'k', kind: 'interview_answer', ...over }) as FieldOption

describe('laneTones', () => {
  it('colours rating lanes as the rest of the app does', () => {
    const t = laneTones(
      field({ kind: 'rating' }),
      lanes('must_hire', 'do_not_hire')
    )
    expect(t.get('must_hire')).toBe(RATING_TONES.must_hire)
    expect(t.get('do_not_hire')).toBe(RATING_TONES.do_not_hire)
  })

  it('shades a scale from red at the low end to green at the high end', () => {
    const t = laneTones(
      field({ ordinal: true }),
      lanes('1', '2', '3', '4', '5')
    )
    expect(t.get('1')?.bg).toBe('bg-red-100')
    expect(t.get('3')?.bg).toBe('bg-amber-100')
    expect(t.get('5')?.bg).toBe('bg-green-100')
  })

  it('gives each choice its own colour and leaves No value grey', () => {
    const t = laneTones(field({}), lanes('Research', 'Visual', NO_VALUE))
    expect(t.get('Research')).not.toEqual(t.get('Visual'))
    expect(t.get(NO_VALUE)).toBe(NEUTRAL)
  })
})
