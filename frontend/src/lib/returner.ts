import type { Application } from '@/generated/model'

export type ReturnerKind = NonNullable<Application['returner_kind']>

export const RETURNER_LABEL: Record<ReturnerKind, string> = {
  generate: 'Returner',
  software: 'Prev-Software',
  data: 'Prev-Data',
  games: 'Prev-Games',
  hardware: 'Prev-Hardware',
  orgstrat: 'Prev-OrgStrat',
}
export const RETURNER_KINDS = Object.keys(RETURNER_LABEL) as ReturnerKind[]

// generate shows the logo instead of a dot.
export const RETURNER_DOT: Record<Exclude<ReturnerKind, 'generate'>, string> = {
  software: 'bg-yellow-400',
  data: 'bg-green-500',
  games: 'bg-purple-500',
  hardware: 'bg-red-500',
  orgstrat: 'bg-pink-400',
}

// The API types the kind as a plain string; anything unknown falls back to the logo.
export function toReturnerKind(
  v: string | null | undefined
): ReturnerKind | null {
  return RETURNER_KINDS.includes(v as ReturnerKind) ? (v as ReturnerKind) : null
}
