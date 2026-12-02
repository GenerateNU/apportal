import { describe, expect, it } from 'vitest'
import {
  availabilityChips,
  availabilitySlotOptions,
  slotLabel,
} from './meetingAvailability'

describe('availability slots', () => {
  it('keeps two slots on the same day apart, in day then time order', () => {
    expect(
      availabilityChips([
        'Wednesday 6:00-7:30PM',
        'Monday 7:30-9:00 PM',
        'Monday 6:00-7:30 PM',
      ])
    ).toEqual(['M 6–7:30p', 'M 7:30–9p', 'W 6–7:30p'])
  })

  it('treats spacing drift as the same slot', () => {
    expect(
      availabilitySlotOptions([
        'Monday 6:00-7:30 PM',
        'Monday 6:00 - 7:30PM',
        'Thursday',
      ])
    ).toEqual(['Monday 6:00–7:30 PM', 'Thursday'])
    expect(slotLabel('Monday 6:00 - 7:30PM')).toBe('Monday 6:00–7:30 PM')
  })
})
