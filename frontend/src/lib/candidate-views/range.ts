export type RangeMode = 'at_least' | 'at_most' | 'between' | 'exactly'

export const RANGE_MODES: { value: RangeMode; label: string }[] = [
  { value: 'at_least', label: 'at least' },
  { value: 'at_most', label: 'at most' },
  { value: 'between', label: 'between' },
  { value: 'exactly', label: 'exactly' },
]

interface Bounds {
  min?: number
  max?: number
}

// The operator a saved min/max reads as; an empty one starts as "at least".
export function rangeMode({ min, max }: Bounds): RangeMode {
  if (min !== undefined && max !== undefined) {
    return min === max ? 'exactly' : 'between'
  }
  return max !== undefined ? 'at_most' : 'at_least'
}

// Switching operator keeps whichever number was already typed.
export function withMode({ min, max }: Bounds, mode: RangeMode): Bounds {
  const n = min ?? max
  switch (mode) {
    case 'at_least':
      return { min: n }
    case 'at_most':
      return { max: n }
    case 'exactly':
      return { min: n, max: n }
    case 'between':
      return { min, max: max === min ? undefined : max }
  }
}

// One number typed under the current operator, as min/max.
export function withValue(
  b: Bounds,
  mode: RangeMode,
  which: 'first' | 'second',
  n: number | undefined
): Bounds {
  switch (mode) {
    case 'at_least':
      return { min: n }
    case 'at_most':
      return { max: n }
    case 'exactly':
      return { min: n, max: n }
    case 'between':
      return which === 'first' ? { ...b, min: n } : { ...b, max: n }
  }
}
