'use client'

import { useEffect, useState, type MouseEvent } from 'react'
import Link from 'next/link'
import { Check, CheckCircle2, Clock, Mail, Send } from 'lucide-react'
import { Tooltip } from '@/components/Tooltip'
import { Badge } from '@/components/ui/badge'
import { TABLE_ROW } from '@/components/ui/table-styles'
import { useToast } from '@/components/ui/toast'
import type { ApplicationStage } from '@/lib/api/types'
import { cn } from '@/lib/utils'
import {
  stageBadge,
  stageLabel,
} from '@/app/(portal)/(staff)/cycles/[cycleId]/applicants/components/constants'
import {
  REVIEW_STATE_BADGE,
  REVIEW_STATE_DOT,
  type ReviewState,
} from '../../my-reviews/constants'
import { INTERVIEW_STATE_LABEL } from '../constants'
import { formatDeadline } from '@/lib/deadline'

// Same tracks as my-reviews' ReviewRow, plus one for the copy-email button
// (that row's action lives in its own hover-arrow column instead).
const GRID =
  'grid-cols-[1rem_minmax(0,1fr)_7rem_2rem] sm:grid-cols-[1rem_minmax(0,1fr)_minmax(0,1.2fr)_5rem_7rem_2rem] lg:grid-cols-[1rem_minmax(0,1fr)_minmax(0,1.2fr)_9.5rem_5rem_7rem_2rem]'

// How long the row stays ticked before the mail icon comes back.
const COPIED_FEEDBACK_MS = 1500

function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })
}

export function InterviewRow({
  applicationId,
  name,
  email,
  stage,
  scheduledAt,
  requestedAt,
  onToggleRequested,
  state,
}: {
  applicationId: string
  name: string
  // Absent when the applicant has no address on file, which leaves the copy
  // button hidden rather than offering a copy that yields nothing.
  email?: string
  stage?: ApplicationStage
  scheduledAt?: string
  requestedAt?: string
  // Absent when the viewer can't mark it, e.g. a chief looking at someone else's queue.
  onToggleRequested?: () => void
  state: ReviewState
}) {
  const toast = useToast()
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), COPIED_FEEDBACK_MS)
    return () => clearTimeout(timer)
  }, [copied])

  async function copyEmail(e: MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    if (!email) return
    try {
      await navigator.clipboard.writeText(email)
      setCopied(true)
      toast('Email copied', { variant: 'success' })
    } catch {
      // Clipboard access needs a secure context and can be blocked outright,
      // and a copy that silently does nothing is worse than saying so.
      toast('Could not copy. Select the address instead', { variant: 'error' })
    }
  }

  function toggleRequested(e: MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    onToggleRequested?.()
  }

  return (
    <Link
      href={`/my-interviews/${applicationId}`}
      className={cn('group grid items-center gap-3 text-left', GRID, TABLE_ROW)}
    >
      <span
        className={`h-4 w-4 rounded-full border-2 ${REVIEW_STATE_DOT[state]}`}
      />

      <span className="text-text-default min-w-0 truncate text-sm font-medium">
        {name}
      </span>
      <span className="text-text-subtle hidden min-w-0 truncate text-xs sm:block">
        {email}
      </span>

      {stage && (
        <span className="hidden lg:block">
          <Badge className={stageBadge[stage]}>{stageLabel[stage]}</Badge>
        </span>
      )}

      <span className="text-text-subtle hidden text-xs sm:flex">
        {scheduledAt ? (
          <Tooltip
            label={`Interview scheduled ${formatDeadline(new Date(scheduledAt))}`}
          >
            <span className="flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {shortDate(scheduledAt)}
            </span>
          </Tooltip>
        ) : requestedAt ? (
          <button
            type="button"
            onClick={toggleRequested}
            disabled={!onToggleRequested}
            title={`Request sent ${formatDeadline(new Date(requestedAt))}${onToggleRequested ? '. Click to undo.' : ''}`}
            className="flex items-center gap-1 text-amber-700 enabled:hover:underline"
          >
            <Send className="h-3.5 w-3.5" />
            Sent
          </button>
        ) : (
          onToggleRequested &&
          state !== 'submitted' && (
            <button
              type="button"
              onClick={toggleRequested}
              title="Mark that you sent the applicant an interview request"
              className="hover:text-ink underline-offset-2 hover:underline"
            >
              Mark sent
            </button>
          )
        )}
      </span>

      <span className="flex">
        <Badge className={REVIEW_STATE_BADGE[state]}>
          {state === 'submitted' && <CheckCircle2 className="h-3 w-3" />}
          {INTERVIEW_STATE_LABEL[state]}
        </Badge>
      </span>

      <span className="flex justify-end">
        {email && (
          <button
            type="button"
            onClick={copyEmail}
            title={`Copy ${email}`}
            className="p-2 hover:bg-gray-100 sm:p-1"
          >
            {copied ? (
              <Check className="h-4 w-4 text-green-600" />
            ) : (
              <Mail className="text-text-faint group-hover:text-ink h-4 w-4 transition-colors" />
            )}
          </button>
        )}
      </span>
    </Link>
  )
}
