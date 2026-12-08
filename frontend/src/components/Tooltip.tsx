'use client'

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'

// How long a tap-opened tooltip stays up, since touch has no mouseleave.
const TOUCH_DISMISS_MS = 1500
const GAP = 8
const noopSubscribe = () => () => {}

export function Tooltip({
  label,
  children,
  className,
  disabled,
  side = 'side',
}: {
  label: ReactNode
  children: ReactNode
  className?: string
  disabled?: boolean
  side?: 'side' | 'bottom'
}) {
  const triggerRef = useRef<HTMLSpanElement>(null)
  const bubbleRef = useRef<HTMLSpanElement>(null)
  const [position, setPosition] = useState({ top: 0, left: 0, flipped: false })
  const [open, setOpen] = useState(false)
  const [touchOpenedAt, setTouchOpenedAt] = useState<number | null>(null)
  const mounted = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  )

  useEffect(() => {
    if (touchOpenedAt === null) return
    const timer = setTimeout(() => setOpen(false), TOUCH_DISMISS_MS)
    return () => clearTimeout(timer)
  }, [touchOpenedAt])

  function show() {
    if (disabled) return
    const rect = triggerRef.current?.getBoundingClientRect()
    if (!rect) return
    const width = bubbleRef.current?.offsetWidth ?? 0
    if (side === 'bottom') {
      const center = rect.left + rect.width / 2
      setPosition({
        top: rect.bottom + GAP,
        left: Math.max(
          GAP + width / 2,
          Math.min(center, window.innerWidth - GAP - width / 2)
        ),
        flipped: false,
      })
      setOpen(true)
      return
    }
    const flipped =
      rect.right + GAP + width > window.innerWidth &&
      rect.left - GAP - width >= 0
    setPosition({
      top: rect.top + rect.height / 2,
      left: flipped ? rect.left - GAP : rect.right + GAP,
      flipped,
    })
    setOpen(true)
  }

  return (
    <span
      ref={triggerRef}
      className={cn(
        'relative inline-flex',
        !disabled && 'cursor-default',
        className
      )}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') show()
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') setOpen(false)
      }}
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse') return
        show()
        setTouchOpenedAt(e.timeStamp)
      }}
    >
      {children}
      {mounted &&
        createPortal(
          <span
            ref={bubbleRef}
            className={`text-text-default pointer-events-none fixed z-50 ${side === 'bottom' ? '-translate-x-1/2' : `-translate-y-1/2 ${position.flipped ? '-translate-x-full' : ''}`} rounded-md border border-gray-200 bg-white px-2 py-1 text-xs whitespace-nowrap shadow-sm transition-opacity duration-150 ${open ? 'opacity-100' : 'opacity-0'}`}
            style={{ top: position.top, left: position.left }}
          >
            {label}
          </span>,
          document.body
        )}
    </span>
  )
}
