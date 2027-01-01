'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { SaveIndicatorStatus } from '@/components/ui/save-indicator'

// Saves `value` a beat after it stops changing, one request at a time, and
// flushes when the tab hides or the component unmounts.
export function useAutosave<T>({
  value,
  enabled,
  save,
  delay = 1000,
}: {
  value: T
  enabled: boolean
  save: (value: T) => Promise<unknown>
  delay?: number
}) {
  const serialized = JSON.stringify(value)
  const [status, setStatus] = useState<SaveIndicatorStatus>('idle')
  const latest = useRef({ value, serialized })
  const savedAs = useRef(serialized)
  const saving = useRef(false)
  const saveRef = useRef(save)
  const enabledRef = useRef(enabled)

  useEffect(() => {
    latest.current = { value, serialized }
    saveRef.current = save
    enabledRef.current = enabled
  })

  // Edits made mid-save are picked up by the loop, not a second request.
  const run = useCallback(async () => {
    if (saving.current) return
    saving.current = true
    try {
      while (
        enabledRef.current &&
        latest.current.serialized !== savedAs.current
      ) {
        const snap = latest.current
        setStatus('saving')
        await saveRef.current(snap.value)
        savedAs.current = snap.serialized
        setStatus('saved')
      }
    } catch {
      setStatus('error')
    } finally {
      saving.current = false
    }
  }, [])

  useEffect(() => {
    if (!enabled || serialized === savedAs.current) return
    const timer = setTimeout(() => void run(), delay)
    return () => clearTimeout(timer)
  }, [serialized, enabled, delay, run])

  useEffect(() => {
    const flush = () => void run()
    const onHide = () => document.visibilityState === 'hidden' && flush()
    const onUnload = (e: BeforeUnloadEvent) => {
      if (enabledRef.current && latest.current.serialized !== savedAs.current) {
        flush()
        e.preventDefault()
      }
    }
    window.addEventListener('pagehide', flush)
    window.addEventListener('beforeunload', onUnload)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('beforeunload', onUnload)
      document.removeEventListener('visibilitychange', onHide)
      flush()
    }
  }, [run])

  // Marks the current value as saved, e.g. after an explicit submit.
  const markSaved = useCallback(() => {
    savedAs.current = latest.current.serialized
  }, [])

  return { status, markSaved }
}
