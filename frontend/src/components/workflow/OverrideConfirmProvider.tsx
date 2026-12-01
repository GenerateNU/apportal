'use client'

import { useEffect, useRef, useState } from 'react'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { type OverrideRequest, setOverrideAsker } from '@/lib/api/override'

export function OverrideConfirmProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const [request, setRequest] = useState<OverrideRequest | null>(null)
  const resolve = useRef<((ok: boolean) => void) | null>(null)
  const approved = useRef(new Set<string>())
  const pending = useRef(new Map<string, Promise<boolean>>())
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  useEffect(() => {
    setOverrideAsker((r) => {
      const key = `${window.location.pathname}|${r.level}|${r.reason}`
      const remembered = () =>
        r.level === 'override' && approved.current.has(key)
      if (remembered()) return Promise.resolve(true)
      const inFlight = pending.current.get(key)
      if (inFlight) return inFlight
      const asked = queue.current
        .then(() =>
          remembered()
            ? true
            : new Promise<boolean>((done) => {
                resolve.current = done
                setRequest(r)
              })
        )
        .then((ok) => {
          if (ok && r.level === 'override') approved.current.add(key)
          pending.current.delete(key)
          return ok
        })
      queue.current = asked
      pending.current.set(key, asked)
      return asked
    })
    return () => setOverrideAsker(undefined)
  }, [])

  const answer = (ok: boolean) => {
    resolve.current?.(ok)
    resolve.current = null
    setRequest(null)
  }

  const destructive = request?.level === 'destructive'
  return (
    <>
      {children}
      <ConfirmDialog
        open={!!request}
        onOpenChange={(open) => !open && answer(false)}
        title={destructive ? 'Are you sure?' : 'This needs an override'}
        description={
          destructive ? (
            request?.reason ? (
              `${request.reason}.`
            ) : (
              'Do you want to continue?'
            )
          ) : (
            <>
              {request?.reason}
              {request?.reason && '. '}
              It goes past what the workflow normally allows. It will be
              recorded, and you won&apos;t be asked again on this page.
            </>
          )
        }
        confirmLabel={destructive ? 'Yes, continue' : 'Override'}
        onConfirm={() => answer(true)}
      />
    </>
  )
}
