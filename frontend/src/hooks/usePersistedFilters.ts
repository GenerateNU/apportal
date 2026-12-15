'use client'

import { useEffect, useRef, useState } from 'react'

// Exported for tests: parsing is the only part of this with a failure mode
// worth covering, and vitest runs in node, where there is no localStorage.
export function parseStoredFilters<T extends object>(
  raw: string | null
): Partial<T> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      return {}
    return parsed as Partial<T>
  } catch {
    return {}
  }
}

/**
 * Keeps a page's filter selections in localStorage under one key.
 *
 * The caller keeps its own useState as before and hands over a `snapshot` of
 * the values to store plus a `restore` that applies what came back — so this
 * writes the whole snapshot from an effect rather than making every setter a
 * write-through wrapper. Anything the caller can't validate until its own data
 * has loaded (a stored cycle id, say) gates the restore with `ready`.
 *
 * Restores again whenever `key` changes, so `restore` must apply defaults for
 * anything missing from what it's given.
 *
 * Returns whether the current key's restore has run.
 */
export function usePersistedFilters<T extends object>(
  key: string,
  snapshot: T,
  restore: (stored: Partial<T>) => void,
  ready = true
): boolean {
  const [restoredKey, setRestoredKey] = useState<string | null>(null)
  const restoring = useRef<string | null>(null)

  // In an effect, not a useState initializer, so the server markup and the
  // first client render match before localStorage is consulted.
  useEffect(() => {
    if (!ready || restoring.current === key) return
    restoring.current = key
    restore(parseStoredFilters<T>(localStorage.getItem(key)))
    setRestoredKey(key)
  }, [key, ready, restore])

  // Waits for this key's restore, so neither first-render defaults nor the
  // previous key's values get written under it.
  const serialized = JSON.stringify(snapshot)
  useEffect(() => {
    if (restoredKey !== key) return
    localStorage.setItem(key, serialized)
  }, [key, serialized, restoredKey])

  return restoredKey === key
}
