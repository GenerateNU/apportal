'use client'

import { useState } from 'react'
import { Check, ChevronDown, ChevronRight, Copy, Send } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { PersonCell } from '@/components/ui/person-cell'
import type { DecisionRow, DecisionTemplate } from '@/lib/api/types'
import { useMarkGenericSent } from '@/lib/queries/decisions'
import { STATUS_BADGE } from './constants'
import { fillTemplate } from './render'
import { useCopy } from './useCopy'
import { useBranchName } from './useBranchName'

export function NoInterviewCard({
  rows,
  template,
  cycleId,
  cycleName,
  roleName,
}: {
  rows: DecisionRow[]
  template?: DecisionTemplate
  cycleId: string
  cycleName: string
  roleName: string
}) {
  const { copy, copiedKey } = useCopy()
  const markSent = useMarkGenericSent(cycleId)
  const [showLetter, setShowLetter] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const unsent = rows.filter((r) => !r.sent_at)
  const branchName = useBranchName(cycleId)
  const vars = {
    applicant_name: 'there',
    branch: branchName,
    role: roleName,
    cycle: cycleName,
  }
  const subject = fillTemplate(template?.subject ?? '', vars)
  const body = fillTemplate(template?.body ?? '', vars)

  return (
    <div className="flex flex-col border border-gray-200 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-ink text-sm font-semibold">
            {unsent.length > 0 ? `${unsent.length} to send` : 'All sent'}
          </span>
          <span className="text-text-muted text-xs">
            One letter for everyone. Send it once with everyone in BCC.
          </span>
        </div>
        <span className="text-text-muted text-sm tabular-nums">
          {rows.length - unsent.length} sent
        </span>
      </div>

      {unsent.length > 0 && (
        <ol className="divide-y divide-gray-100 border-t border-gray-100">
          <Step n={1} label="Copy everyone's email for BCC">
            <Button
              variant="outline"
              onClick={() =>
                copy(
                  unsent.map((r) => r.email).join(', '),
                  'emails',
                  'email list'
                )
              }
            >
              {copiedKey === 'emails' ? (
                <Check size={14} />
              ) : (
                <Copy size={14} />
              )}
              Copy {unsent.length} emails
            </Button>
          </Step>
          <Step
            n={2}
            label={
              <>
                Copy the letter
                <button
                  type="button"
                  onClick={() => setShowLetter((v) => !v)}
                  aria-expanded={showLetter}
                  className="text-text-muted hover:text-ink ml-3 inline-flex items-center gap-1 text-xs"
                >
                  Preview
                  {showLetter ? (
                    <ChevronDown size={13} />
                  ) : (
                    <ChevronRight size={13} />
                  )}
                </button>
              </>
            }
            below={
              showLetter && (
                <div className="mt-3 border border-gray-100 bg-gray-50/60 px-4 py-3 text-sm">
                  <p className="text-ink mb-2 font-medium">{subject}</p>
                  <p className="text-text-default whitespace-pre-wrap">
                    {body}
                  </p>
                </div>
              )
            }
          >
            <Button
              variant="outline"
              onClick={() => copy(`${subject}\n\n${body}`, 'letter', 'letter')}
              disabled={!template}
            >
              {copiedKey === 'letter' ? (
                <Check size={14} />
              ) : (
                <Copy size={14} />
              )}
              Copy letter
            </Button>
          </Step>
          <Step n={3} label="Send it, then mark it done">
            <Button onClick={() => setConfirming(true)}>
              <Send size={14} />
              Mark all sent
            </Button>
          </Step>
        </ol>
      )}

      <div className="text-text-subtle flex items-center justify-between border-t border-gray-100 bg-gray-50/60 px-5 py-2 text-xs font-medium">
        <span>{rows.length} people</span>
        <span>Status</span>
      </div>
      <ul className="max-h-96 divide-y divide-gray-100 overflow-y-auto border-t border-gray-100">
        {rows.map((r) => (
          <li
            key={r.application_id}
            className="flex items-center justify-between gap-3 px-5 py-2.5"
          >
            <div className="flex min-w-0 items-center gap-2">
              <PersonCell name={r.full_name} secondary={r.email} />
              {r.stage === 'withdrawn' && (
                <Badge size="sm" className="bg-gray-100 text-gray-500">
                  Withdrawn
                </Badge>
              )}
            </div>
            <Badge
              size="sm"
              className={r.sent_at ? STATUS_BADGE.sent : 'text-text-muted'}
            >
              {r.sent_at ? 'Sent' : 'Not sent'}
            </Badge>
          </li>
        ))}
      </ul>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Mark ${unsent.length} letters sent?`}
        description="Only do this after the email has gone out. Anyone who hasn't withdrawn will be marked rejected."
        confirmLabel="Mark sent"
        pending={markSent.isPending}
        onConfirm={() =>
          markSent.mutate(
            unsent.map((r) => r.application_id),
            { onSuccess: () => setConfirming(false) }
          )
        }
      />
    </div>
  )
}

function Step({
  n,
  label,
  below,
  children,
}: {
  n: number
  label: React.ReactNode
  below?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <li className="px-5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-ink flex items-center gap-3 text-sm">
          <span className="text-text-subtle flex size-6 shrink-0 items-center justify-center border border-gray-200 text-xs tabular-nums">
            {n}
          </span>
          {label}
        </span>
        {children}
      </div>
      {below}
    </li>
  )
}
