import { describe, expect, it } from 'vitest'
import { rangeMode, withMode, withValue } from './range'

describe('rangeMode', () => {
  it('reads a saved min/max as an operator', () => {
    expect(rangeMode({})).toBe('at_least')
    expect(rangeMode({ min: 4 })).toBe('at_least')
    expect(rangeMode({ max: 3 })).toBe('at_most')
    expect(rangeMode({ min: 2, max: 4 })).toBe('between')
    expect(rangeMode({ min: 5, max: 5 })).toBe('exactly')
  })
})

describe('withMode', () => {
  it('keeps the number already typed when the operator changes', () => {
    expect(withMode({ min: 4 }, 'at_most')).toEqual({ max: 4 })
    expect(withMode({ max: 3 }, 'exactly')).toEqual({ min: 3, max: 3 })
    expect(withMode({ min: 5, max: 5 }, 'between')).toEqual({
      min: 5,
      max: undefined,
    })
    expect(withMode({ min: 2, max: 4 }, 'at_least')).toEqual({ min: 2 })
  })
})

describe('withValue', () => {
  it('turns a typed number into min/max for the operator', () => {
    expect(withValue({}, 'at_least', 'first', 4)).toEqual({ min: 4 })
    expect(withValue({}, 'at_most', 'first', 3)).toEqual({ max: 3 })
    expect(withValue({}, 'exactly', 'first', 5)).toEqual({ min: 5, max: 5 })
    expect(withValue({ min: 2 }, 'between', 'second', 4)).toEqual({
      min: 2,
      max: 4,
    })
  })
})
