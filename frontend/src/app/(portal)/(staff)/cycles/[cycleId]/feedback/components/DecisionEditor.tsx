'use client'

import { useState } from 'react'
import { Check, Copy, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/Tooltip'
import type { DecisionRow, DecisionTemplate } from '@/lib/api/types'
import { useUpsertDecision } from '@/lib/queries/decisions'
import { useRoleLookup } from '@/lib/queries/roles'
import { cn } from '@/lib/utils'
import { letterParts, letterVars, renderDecision } from './render'
import { useBranchName } from './useBranchName'
import { useCopy } from './useCopy'
import { useFeedbackDraft } from './useFeedbackDraft'

const BLANK = {
  feedback: 'Why we moved forward with others. Two to three sentences.',
  compliments: 'What stood out about them. Two to three sentences.',
}

interface DecisionEditorProps {
  row: DecisionRow
  template?: DecisionTemplate
  cycleName: string
  cycleId: string
  onSent?: () => void
}

export function DecisionEditor({
  row,
  template,
  cycleName,
  cycleId,
  onSent,
}: DecisionEditorProps) {
  const { roleLabel } = useRoleLookup()
  const branchName = useBranchName(cycleId)
  const draft = useFeedbackDraft(row, cycleId, true)
  const upsert = useUpsertDecision(cycleId)
  const { copy, copiedKey } = useCopy()
  const [editing, setEditing] = useState(false)

  const rendered = renderDecision(
    { ...row, feedback: draft.feedback, compliments: draft.compliments },
    template,
    cycleName,
    roleLabel(row.role_id),
    branchName
  )
  const [handDraft, setHandDraft] = useState('')
  const sent = !!row.sent_at
  const overridden = !!row.body_override
  const unfinished = !overridden && rendered.missing.length > 0
  const key = row.application_id

  const values = { feedback: draft.feedback, compliments: draft.compliments }
  const setters = {
    feedback: draft.setFeedback,
    compliments: draft.setCompliments,
  }

  return (
    <div className="border-t border-gray-200 bg-gray-50/60 px-5 py-4">
      <div className="mx-auto flex max-w-3xl flex-col border border-gray-200 bg-white">
        <Field
          label="To"
          value={row.email}
          copied={copiedKey === `${key}-email`}
          onCopy={() => copy(row.email, `${key}-email`, 'email address')}
        />
        <Field
          label="Subject"
          value={rendered.subject}
          copied={copiedKey === `${key}-subject`}
          onCopy={() => copy(rendered.subject, `${key}-subject`, 'subject')}
        />

        <div className="text-text-default px-5 py-4 text-sm leading-relaxed">
          {editing ? (
            <textarea
              value={handDraft}
              onChange={(e) => setHandDraft(e.target.value)}
              rows={14}
              className="focus:border-ink w-full resize-y border border-gray-200 px-3 py-2 outline-none"
            />
          ) : overridden ? (
            <p className="break-words whitespace-pre-wrap">{rendered.body}</p>
          ) : (
            letterParts(
              template?.body ?? '',
              letterVars(row, cycleName, roleLabel(row.role_id), branchName)
            ).map((part, i) =>
              part.kind === 'text' ? (
                <span key={i} className="break-words whitespace-pre-wrap">
                  {part.text}
                </span>
              ) : (
                <textarea
                  key={i}
                  value={values[part.name]}
                  onChange={(e) => setters[part.name](e.target.value)}
                  placeholder={BLANK[part.name]}
                  rows={2}
                  className={cn(
                    'my-1 block field-sizing-content w-full resize-none border-b-2 px-2 py-1 outline-none',
                    values[part.name]
                      ? 'focus:border-ink border-gray-200 bg-gray-50'
                      : 'focus:border-ink border-amber-400 bg-amber-50/60'
                  )}
                />
              )
            )
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 px-5 py-3">
          {editing ? (
            <>
              <Button
                size="sm"
                onClick={() => {
                  upsert.mutate({
                    applicationId: key,
                    body_override: handDraft,
                  })
                  setEditing(false)
                }}
              >
                Save message
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setEditing(false)}
              >
                Cancel
              </Button>
            </>
          ) : (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => copy(rendered.body, `${key}-body`, 'message')}
              >
                {copiedKey === `${key}-body` ? (
                  <Check size={13} />
                ) : (
                  <Copy size={13} />
                )}
                {copiedKey === `${key}-body` ? 'Copied' : 'Copy message'}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setHandDraft(row.body_override ?? rendered.body)
                  setEditing(true)
                }}
              >
                Edit by hand
              </Button>
              {overridden && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    upsert.mutate({ applicationId: key, body_override: '' })
                  }
                >
                  <Undo2 size={13} />
                  Revert to template
                </Button>
              )}
              <span className="text-text-faint ml-auto text-xs">
                {draft.saving ? 'Saving…' : 'Saved'}
              </span>
              <Tooltip
                side="bottom"
                disabled={!unfinished || sent}
                label="Fill in the highlighted parts first"
              >
                <Button
                  size="sm"
                  variant={sent ? 'ghost' : 'default'}
                  disabled={upsert.isPending || (unfinished && !sent)}
                  title={
                    sent
                      ? undefined
                      : `Records it as sent and moves ${row.full_name} to rejected`
                  }
                  onClick={() =>
                    upsert.mutate(
                      { applicationId: key, mark_sent: !sent },
                      { onSuccess: () => !sent && onSent?.() }
                    )
                  }
                >
                  {sent ? 'Undo, not sent' : 'Mark sent & reject'}
                </Button>
              </Tooltip>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function Field({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string
  value: string
  copied: boolean
  onCopy: () => void
}) {
  return (
    <div className="flex items-center gap-3 border-b border-gray-100 px-5 py-2.5 text-sm">
      <span className="text-text-subtle w-14 shrink-0 text-xs">{label}</span>
      <span className="text-ink min-w-0 flex-1 truncate">{value}</span>
      <button
        type="button"
        onClick={onCopy}
        className="text-text-subtle hover:text-ink inline-flex shrink-0 items-center gap-1 text-xs"
      >
        {copied ? <Check size={12} /> : <Copy size={12} />}
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  )
}
