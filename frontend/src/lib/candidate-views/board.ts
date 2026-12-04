export const NO_VALUE = '__none__'

export interface Lane {
  key: string
  label: string
  appIds: string[]
}

export interface LaneOption {
  key: string
  label: string
}

export type ColumnValues = Record<string, Record<string, unknown> | undefined>

function keysFor(value: unknown): string[] {
  if (value == null || value === '') return []
  return Array.isArray(value) ? value.map(String) : [String(value)]
}

// Known values first (in the field's own order), then any others, then "No value" if anyone has none.
export function groupApplicants({
  appIds,
  columns,
  groupBy,
  options = [],
}: {
  appIds: string[]
  columns: ColumnValues
  groupBy: string
  options?: LaneOption[]
}): Lane[] {
  const lanes = new Map<string, Lane>(
    options.map((o) => [o.key, { ...o, appIds: [] }])
  )
  const none: Lane = { key: NO_VALUE, label: 'No value', appIds: [] }
  const extra: string[] = []
  for (const id of appIds) {
    const keys = keysFor(columns[id]?.[groupBy])
    if (keys.length === 0) none.appIds.push(id)
    for (const k of new Set(keys)) {
      if (!lanes.has(k)) {
        lanes.set(k, { key: k, label: k, appIds: [] })
        extra.push(k)
      }
      lanes.get(k)!.appIds.push(id)
    }
  }
  extra.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  return [
    ...options.map((o) => lanes.get(o.key)!),
    ...extra.map((k) => lanes.get(k)!),
    ...(none.appIds.length > 0 ? [none] : []),
  ]
}
