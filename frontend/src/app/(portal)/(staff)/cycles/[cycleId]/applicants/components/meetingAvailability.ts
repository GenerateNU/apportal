import type { Question, WrittenAnswer } from '@/lib/api/types'

// "Meeting Availability for the Fall Semester" is a regular per-cycle/role
// checkbox question authored in the admin builder, not a dedicated field —
// matched by text (case-insensitively, substring) since cycles author their
// own exact wording and formatting.
export function isAvailabilityQuestion(text: string): boolean {
  return text.toLowerCase().includes('availability')
}

// Day-name substring match rather than exact string equality: the same
// question asked for different roles has used slightly different spacing
// (e.g. "6:00-7:30 PM" vs "6:00-7:30PM"), so matching on the day name alone
// is what's actually stable across cycles.
export const AVAILABILITY_DAY_OPTIONS = [
  { code: 'M', day: 'monday', label: 'Monday' },
  { code: 'T', day: 'tuesday', label: 'Tuesday' },
  { code: 'W', day: 'wednesday', label: 'Wednesday' },
  { code: 'Th', day: 'thursday', label: 'Thursday' },
] as const

// Single source of truth for a day's display label, shared by anything
// showing a MeetingDay value (a preference list's chosen meeting day, its
// picker, etc.) — keyed the same way AVAILABILITY_DAY_OPTIONS.day is.
export const MEETING_DAY_LABEL: Record<
  (typeof AVAILABILITY_DAY_OPTIONS)[number]['day'],
  string
> = Object.fromEntries(
  AVAILABILITY_DAY_OPTIONS.map((d) => [d.day, d.label])
) as Record<(typeof AVAILABILITY_DAY_OPTIONS)[number]['day'], string>

export function findAvailabilityQuestionId(
  questions: Question[] | undefined
): string | undefined {
  return questions?.find((q) => isAvailabilityQuestion(q.question_text))?.id
}

type Slot = { order: number; code: string; label: string; time: string }

function parseSlot(option: string): Slot | null {
  const lower = option.toLowerCase()
  const order = AVAILABILITY_DAY_OPTIONS.findIndex((d) => lower.includes(d.day))
  if (order === -1) return null
  const d = AVAILABILITY_DAY_OPTIONS[order]
  const time = option
    .replace(new RegExp(d.day, 'i'), '')
    .replace(/\s*[-–—]\s*/g, '–')
    .replace(/\s*(am|pm)\b/gi, (_, m: string) => ` ${m.toUpperCase()}`)
    .replace(/\s+/g, ' ')
    .trim()
  return { order, code: d.code, label: d.label, time }
}

function slotKey(slot: Slot) {
  return `${slot.order}|${slot.time.replace(/\s+/g, '').toLowerCase()}`
}

export function slotLabel(option: string): string {
  const slot = parseSlot(option)
  if (!slot) return option.trim()
  return slot.time ? `${slot.label} ${slot.time}` : slot.label
}

function compactTime(time: string) {
  return time
    .replace(/\s+/g, '')
    .replace(/:00/g, '')
    .replace(/PM/g, 'p')
    .replace(/AM/g, 'a')
}

function sortedSlots(options: string[]) {
  const byKey = new Map<string, Slot>()
  for (const o of options) {
    const slot = parseSlot(o)
    if (slot) byKey.set(slotKey(slot), slot)
  }
  return [...byKey.values()].sort(
    (a, b) => a.order - b.order || a.time.localeCompare(b.time)
  )
}

// Compact chips for a checkbox answer's selected options, so two slots on the
// same day stay distinct: ["Monday 6:00-7:30 PM", "Monday 7:30-9 PM"] -> ["M 6–7:30p", "M 7:30–9p"].
export function availabilityChips(
  options: string[] | null | undefined
): string[] {
  return sortedSlots(options ?? []).map((s) =>
    s.time ? `${s.code} ${compactTime(s.time)}` : s.code
  )
}

// The distinct slots across every role's availability question, for the filter.
export function availabilitySlotOptions(options: string[]): string[] {
  return sortedSlots(options).map((s) =>
    s.time ? `${s.label} ${s.time}` : s.label
  )
}

export function availabilityOptionsFor(
  answers: WrittenAnswer[] | undefined,
  questionId: string | undefined
): string[] | null | undefined {
  if (!questionId) return undefined
  return answers?.find((a) => a.question_id === questionId)?.answer_options
}
