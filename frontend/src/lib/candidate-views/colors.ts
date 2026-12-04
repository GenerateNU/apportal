import type { InterviewRating } from '@/lib/api/types'
import { NO_VALUE, type Lane } from './board'
import type { FieldOption } from './fields'

// Tailwind needs whole class names, so each tone is spelled out.
export interface Tone {
  bg: string
  text: string
  accent: string
}

export const NEUTRAL: Tone = {
  bg: 'bg-gray-100',
  text: 'text-text-muted',
  accent: 'border-l-gray-300',
}

// Matches RATING_COLORS, plus the card edge.
export const RATING_TONES: Record<InterviewRating, Tone> = {
  must_hire: {
    bg: 'bg-green-100',
    text: 'text-green-700',
    accent: 'border-l-green-400',
  },
  great: {
    bg: 'bg-teal-100',
    text: 'text-teal-700',
    accent: 'border-l-teal-400',
  },
  good: {
    bg: 'bg-blue-100',
    text: 'text-blue-700',
    accent: 'border-l-blue-400',
  },
  neutral: {
    bg: 'bg-gray-100',
    text: 'text-gray-700',
    accent: 'border-l-gray-300',
  },
  do_not_hire: {
    bg: 'bg-red-100',
    text: 'text-red-700',
    accent: 'border-l-red-400',
  },
}

// Low to high.
const SCALE: Tone[] = [
  { bg: 'bg-red-100', text: 'text-red-700', accent: 'border-l-red-400' },
  {
    bg: 'bg-orange-100',
    text: 'text-orange-700',
    accent: 'border-l-orange-400',
  },
  { bg: 'bg-amber-100', text: 'text-amber-800', accent: 'border-l-amber-400' },
  { bg: 'bg-lime-100', text: 'text-lime-800', accent: 'border-l-lime-500' },
  { bg: 'bg-green-100', text: 'text-green-700', accent: 'border-l-green-400' },
]

const CATEGORICAL: Tone[] = [
  { bg: 'bg-blue-100', text: 'text-blue-700', accent: 'border-l-blue-400' },
  {
    bg: 'bg-purple-100',
    text: 'text-purple-700',
    accent: 'border-l-purple-400',
  },
  { bg: 'bg-pink-100', text: 'text-pink-700', accent: 'border-l-pink-400' },
  {
    bg: 'bg-orange-100',
    text: 'text-orange-700',
    accent: 'border-l-orange-400',
  },
  { bg: 'bg-teal-100', text: 'text-teal-700', accent: 'border-l-teal-400' },
  { bg: 'bg-amber-100', text: 'text-amber-800', accent: 'border-l-amber-400' },
  {
    bg: 'bg-indigo-100',
    text: 'text-indigo-700',
    accent: 'border-l-indigo-400',
  },
  { bg: 'bg-cyan-100', text: 'text-cyan-700', accent: 'border-l-cyan-400' },
]

export function ratingTone(value: unknown): Tone | undefined {
  return RATING_TONES[value as InterviewRating]
}

// A colour per board lane: ratings as everywhere else, scales red to green, choices from a palette.
export function laneTones(
  field: FieldOption | undefined,
  lanes: Lane[]
): Map<string, Tone> {
  const tones = new Map<string, Tone>()
  const valued = lanes.filter((l) => l.key !== NO_VALUE && l.key !== 'all')
  valued.forEach((lane, i) => {
    let tone: Tone
    if (field?.kind === 'rating') {
      tone = ratingTone(lane.key) ?? NEUTRAL
    } else if (field?.ordinal) {
      const step =
        valued.length === 1
          ? SCALE.length - 1
          : Math.round((i * (SCALE.length - 1)) / (valued.length - 1))
      tone = SCALE[step]
    } else {
      tone = CATEGORICAL[i % CATEGORICAL.length]
    }
    tones.set(lane.key, tone)
  })
  for (const l of lanes) if (!tones.has(l.key)) tones.set(l.key, NEUTRAL)
  return tones
}
