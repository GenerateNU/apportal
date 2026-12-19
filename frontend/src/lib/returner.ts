// The returner kinds a chief can set, mirroring the backend's ReturnerKind.
export const RETURNER_KINDS = [
  'generate',
  'software',
  'data',
  'games',
  'hardware',
  'orgstrat',
] as const

export type ReturnerKind = (typeof RETURNER_KINDS)[number]

export const RETURNER_LABEL: Record<ReturnerKind, string> = {
  generate: 'Returner',
  software: 'Prev-Software',
  data: 'Prev-Data',
  games: 'Prev-Games',
  hardware: 'Prev-Hardware',
  orgstrat: 'Prev-OrgStrat',
}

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
