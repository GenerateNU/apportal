'use client'

import { useState } from 'react'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  RANGE_MODES,
  rangeMode,
  withMode,
  withValue,
  type RangeMode,
} from '@/lib/candidate-views/range'

const NO_SPIN =
  '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none'

// "[at least ▾] [4]" or "[between ▾] [3] and [5]". A fixed scale (a score question's 1–5) is picked, not typed.
export function RangePicker({
  label,
  min,
  max,
  scale,
  integer = false,
  autoFocus,
  onChange,
}: {
  label: string
  min?: number
  max?: number
  scale?: number[]
  // Score questions store whole numbers; the backend rejects a decimal for them.
  integer?: boolean
  autoFocus?: boolean
  onChange: (min?: number, max?: number) => void
}) {
  // Held locally so an operator picked before any number isn't lost.
  const [mode, setMode] = useState<RangeMode>(() => rangeMode({ min, max }))
  const emit = (b: { min?: number; max?: number }) => onChange(b.min, b.max)
  const first = mode === 'at_most' ? max : min

  // In "between", each side only offers values that keep the range possible.
  const fits = (n: number, which: 'first' | 'second') =>
    mode !== 'between' ||
    (which === 'first'
      ? max === undefined || n <= max
      : min === undefined || n >= min)

  const number = (
    which: 'first' | 'second',
    v: number | undefined,
    focus?: boolean
  ) => {
    const set = (n: number | undefined) =>
      emit(withValue({ min, max }, mode, which, n))
    const name = `${label} ${which === 'first' ? 'value' : 'upper value'}`
    return scale ? (
      <Select
        defaultOpen={focus}
        value={v === undefined ? '' : String(v)}
        onValueChange={(x) => set(Number(x))}
      >
        <SelectTrigger aria-label={name} className="h-8 w-20 bg-white">
          <SelectValue placeholder="–" />
        </SelectTrigger>
        <SelectContent>
          {scale
            .filter((n) => fits(n, which))
            .map((n) => (
              <SelectItem key={n} value={String(n)}>
                {n}
              </SelectItem>
            ))}
        </SelectContent>
      </Select>
    ) : (
      <Input
        type="number"
        inputMode={integer ? 'numeric' : 'decimal'}
        step={integer ? 1 : 'any'}
        aria-label={name}
        autoFocus={focus}
        className={`h-8 w-20 bg-white ${NO_SPIN}`}
        value={v ?? ''}
        onChange={(e) => set(parseNumber(e.target.value, integer))}
      />
    )
  }

  return (
    <>
      <Select
        value={mode}
        onValueChange={(m) => {
          setMode(m as RangeMode)
          emit(withMode({ min, max }, m as RangeMode))
        }}
      >
        <SelectTrigger
          aria-label={`${label} comparison`}
          className="h-8 w-28 bg-white"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {RANGE_MODES.map((m) => (
            <SelectItem key={m.value} value={m.value}>
              {m.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {number('first', first, autoFocus)}
      {mode === 'between' && (
        <>
          <span className="text-text-muted">and</span>
          {number('second', max)}
        </>
      )}
    </>
  )
}

export function parseNumber(raw: string, integer: boolean) {
  if (raw.trim() === '') return undefined
  const n = Number(raw)
  if (!Number.isFinite(n)) return undefined
  return integer ? Math.round(n) : n
}

// A score question's scale, when it has one.
export function scaleOf(q: {
  score_min?: number | null
  score_max?: number | null
}) {
  if (q.score_min == null || q.score_max == null || q.score_max < q.score_min) {
    return undefined
  }
  return Array.from(
    { length: q.score_max - q.score_min + 1 },
    (_, i) => q.score_min! + i
  )
}
