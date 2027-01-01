'use client'

import { useState } from 'react'
import { useStoredText } from '@/hooks/useStoredText'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast'
import { apiErrorDetail } from '@/lib/api/client'
import { formatDeadline } from '@/lib/deadline'
import { useIsChief } from '@/lib/queries/cycle-staff'
import {
  NOTE_MAX_LENGTH,
  useNoteMutations,
  useNotes,
} from '@/lib/queries/notes'
import { useCurrentUser } from '@/lib/queries/users'
import { cn } from '@/lib/utils'

const TEXTAREA =
  'focus:border-ink text-text-default placeholder:text-text-subtle w-full resize-none border border-gray-300 bg-white p-2 text-sm focus:outline-none'

// Staff-wide notes on an application, kept apart from reviews and interview comments.
export function ApplicationNotes({
  applicationId,
  className,
}: {
  applicationId: string
  className?: string
}) {
  const { data: notes = [], isLoading } = useNotes(applicationId)
  const { data: me } = useCurrentUser()
  const isChief = useIsChief()
  const m = useNoteMutations(applicationId)
  const toast = useToast()
  const [draft, setDraft] = useStoredText(`note-draft:${applicationId}`)
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(
    null
  )
  const fail = (err: unknown) =>
    toast(apiErrorDetail(err) || 'Something went wrong', { variant: 'error' })

  const add = () =>
    m.create.mutate(draft.trim(), {
      onSuccess: () => setDraft(''),
      onError: fail,
    })
  const save = () =>
    editing &&
    m.update.mutate(
      { noteId: editing.id, body: editing.body.trim() },
      { onSuccess: () => setEditing(null), onError: fail }
    )

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {!isLoading && notes.length === 0 && (
        <p className="text-text-faint text-sm">No notes yet.</p>
      )}
      {notes.map((n) => {
        const mine = n.author_nuid === me?.nuid
        if (editing?.id === n.id)
          return (
            <div key={n.id} className="flex flex-col gap-1.5">
              <textarea
                value={editing.body}
                maxLength={NOTE_MAX_LENGTH}
                onChange={(e) => setEditing({ id: n.id, body: e.target.value })}
                rows={2}
                aria-label="Edit note"
                className={TEXTAREA}
              />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  onClick={save}
                  disabled={m.update.isPending || !editing.body.trim()}
                >
                  Save
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setEditing(null)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )
        return (
          <div key={n.id} className="group border-l-2 border-amber-300 pl-2.5">
            <p className="text-text-default text-sm whitespace-pre-wrap">
              {n.body}
            </p>
            <p className="text-text-faint mt-0.5 flex gap-2 text-xs">
              <span>
                {n.author_name || n.author_nuid} ·{' '}
                {formatDeadline(new Date(n.created_at))}
              </span>
              {mine && (
                <button
                  type="button"
                  onClick={() => setEditing({ id: n.id, body: n.body })}
                  className="hover:text-text-muted"
                >
                  Edit
                </button>
              )}
              {(mine || isChief) && (
                <button
                  type="button"
                  disabled={m.remove.isPending}
                  onClick={() => m.remove.mutate(n.id, { onError: fail })}
                  className="hover:text-red-700"
                >
                  Delete
                </button>
              )}
            </p>
          </div>
        )
      })}
      <div className="mt-1 flex flex-col gap-1.5">
        <textarea
          value={draft}
          maxLength={NOTE_MAX_LENGTH}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && draft.trim())
              add()
          }}
          placeholder="Leave a note…"
          aria-label="New note"
          rows={2}
          className={TEXTAREA}
        />
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={add}
            disabled={m.create.isPending || !draft.trim()}
          >
            Add note
          </Button>
          {draft.length > NOTE_MAX_LENGTH - 100 && (
            <span className="text-text-faint text-xs tabular-nums">
              {NOTE_MAX_LENGTH - draft.length} left
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
