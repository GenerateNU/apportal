'use client'

import { useSyncExternalStore } from 'react'

const listeners = new Set<() => void>()

function subscribe(onChange: () => void) {
  listeners.add(onChange)
  window.addEventListener('storage', onChange)
  return () => {
    listeners.delete(onChange)
    window.removeEventListener('storage', onChange)
  }
}

function read(key: string): string {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

// Text kept in localStorage so an unsent draft survives a refresh; '' clears it.
export function useStoredText(key: string): [string, (value: string) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => ''
  )
  function set(next: string) {
    try {
      if (next) localStorage.setItem(key, next)
      else localStorage.removeItem(key)
    } catch {}
    listeners.forEach((l) => l())
  }
  return [value, set]
}
