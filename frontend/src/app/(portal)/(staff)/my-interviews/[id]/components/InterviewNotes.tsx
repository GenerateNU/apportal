'use client'

import { useState } from 'react'
import { Eye, FileText, Pencil } from 'lucide-react'
import { MarkdownContent } from '@/components/MarkdownContent'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { PanelHeading } from '@/components/ui/panel-heading'
import { SaveIndicator } from '@/components/ui/save-indicator'
import { useAutosave } from '@/hooks/useAutosave'
import type { Interview } from '@/lib/api/types'
import { useUpsertInterview } from '@/lib/queries/interviews'
import { useResolvedScript } from '@/app/(portal)/(staff)/cycles/[cycleId]/interview-script/components/InterviewScriptContent'
import { scriptNotesTemplate } from '@/app/(portal)/(staff)/cycles/[cycleId]/interview-script/components/scriptNotes'

export function InterviewNotes({
  applicationId,
  cycleId,
  role,
  interview,
  canEdit,
}: {
  applicationId: string
  cycleId: string
  role: string
  interview: Interview | undefined
  canEdit: boolean
}) {
  const upsert = useUpsertInterview()
  const { data: script } = useResolvedScript(
    cycleId,
    role,
    interview?.script_id ?? undefined
  )
  const [notes, setNotes] = useState(interview?.notes ?? '')
  const [preview, setPreview] = useState(!canEdit)
  const autosave = useAutosave({
    value: notes,
    enabled: canEdit && !!interview,
    save: (body) =>
      upsert.mutateAsync({
        applicationId,
        option: interview?.route_option,
        body: { notes: body },
      }),
  })

  function insertScript() {
    if (!script) return
    const template = scriptNotesTemplate(script)
    setNotes((current) =>
      current.trim() ? `${current.trimEnd()}\n\n${template}` : template
    )
    setPreview(false)
  }

  if (!canEdit) {
    return notes.trim() ? (
      <section className="flex flex-col gap-4">
        <PanelHeading>Interview notes</PanelHeading>
        <MarkdownContent>{notes}</MarkdownContent>
      </section>
    ) : (
      <EmptyState size="sm" title="No interview notes yet" />
    )
  }

  return (
    <section className="flex flex-col gap-4">
      <PanelHeading aside={<SaveIndicator status={autosave.status} />}>
        Interview notes
      </PanelHeading>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-text-muted max-w-md flex-1 text-sm">
          Shared with the other interviewers on this interview. Insert the
          script for a heading per question, then write under each one.
        </p>
        <span className="flex shrink-0 gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPreview((v) => !v)}
          >
            {preview ? <Pencil size={14} /> : <Eye size={14} />}
            {preview ? 'Edit' : 'Preview'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!script}
            onClick={insertScript}
          >
            <FileText size={14} />
            Insert script
          </Button>
        </span>
      </div>
      {preview ? (
        notes.trim() ? (
          <MarkdownContent>{notes}</MarkdownContent>
        ) : (
          <p className="text-text-subtle text-sm">Nothing written yet.</p>
        )
      ) : (
        <textarea
          aria-label="Interview notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Take notes here…"
          className="focus:border-ink text-ink min-h-[60vh] w-full resize-y border border-gray-300 bg-white p-3 font-mono text-sm leading-relaxed focus:outline-none"
        />
      )}
    </section>
  )
}
