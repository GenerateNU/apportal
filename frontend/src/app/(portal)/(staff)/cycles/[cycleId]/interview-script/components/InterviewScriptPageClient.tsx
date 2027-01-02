'use client'

import { useEffect, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  CornerDownRight,
  Mic,
  Pencil,
  Plus,
  X,
} from 'lucide-react'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { LoadingText } from '@/components/ui/loading-text'
import { Skeleton } from '@/components/ui/skeleton'
import { PageHeader } from '@/components/ui/page-header'
import { PAGE_SHELL } from '@/components/ui/page-shell'
import { useToast } from '@/components/ui/toast'
import { useCycleScope } from '@/hooks/useCycleScope'
import { useIsChief } from '@/lib/queries/cycle-staff'
import { apiErrorDetail } from '@/lib/api/client'
import type {
  InterviewScript,
  InterviewScriptChallengeTrack,
  InterviewScriptQuestion,
} from '@/lib/api/types'
import { getInterviewScriptById } from '@/generated/interview-script/interview-script'
import {
  normalizeScript,
  useInterviewScript,
  useInterviewScriptById,
  useInterviewScriptMutations,
  useInterviewScripts,
  useUpdateInterviewScript,
} from '@/lib/queries/interview-script'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { UnderlineTabs } from '@/components/ui/underline-tabs'
import { cn } from '@/lib/utils'
import { useRouter } from 'next/navigation'
import { Breadcrumbs } from '@/components/ui/breadcrumbs'
import { useCycleTemplateSummary } from '@/lib/queries/cycles'
import { queryKeys } from '@/lib/queries/keys'
import { useQueryClient } from '@tanstack/react-query'
import { FormStatusBadge } from '../../components/FormStatusBadge'
import { useCycleHref } from '@/hooks/useCycleHref'
import { ImageButton, useScriptImage, withImage } from './ScriptImage'
import { ScriptText } from './InterviewScriptContent'

type Status = 'saved' | 'saving' | 'unsaved'
type SectionId = 'opening' | 'questions' | 'challenge' | 'closing' | 'after'

const INLINE =
  'field-sizing-content -mx-2 w-[calc(100%+1rem)] resize-none border border-transparent bg-transparent px-2 py-1.5 outline-none transition-colors placeholder:text-text-faint hover:border-gray-200 focus:border-gray-300'

const SCRIPT_ROW =
  'grid grid-cols-[minmax(0,1fr)_7rem_6rem] items-center gap-4 px-5'

export function InterviewScriptPageClient() {
  const toCycle = useCycleHref()
  const scope = useCycleScope(useIsChief() ? 'chief' : 'lead')
  const { data: summaries = [], isLoading: summariesLoading } =
    useCycleTemplateSummary(scope.cycleId)
  const router = useRouter()

  return (
    <div className={PAGE_SHELL}>
      <PageHeader
        title="Interview script"
        subtitle="What interviewers say and ask, one script per opening. Every interviewer sees it during their interviews."
      />
      {!scope.cycleId ? (
        scope.isLoading ? (
          <LoadingText />
        ) : (
          <EmptyState title="You're not on any cycle yet" />
        )
      ) : scope.roles.roleIds.length === 0 ? (
        <EmptyState title="Add an opening first" />
      ) : (
        <Card padding="none" className="overflow-x-auto">
          <div className="min-w-[32rem]">
            <div
              className={cn(
                SCRIPT_ROW,
                'font-display text-text-subtle grid border-b border-gray-100 py-2 text-[11px] tracking-wider uppercase'
              )}
            >
              <span>Position</span>
              <span>Script</span>
              <span className="text-center">Questions</span>
            </div>
            {scope.roles.roleIds.map((id) => {
              const s = summaries.find((x) => x.role_id === id)
              const href = toCycle(`/cycle/interview-script/${id}`)
              return (
                <div
                  key={id}
                  role="link"
                  tabIndex={0}
                  onClick={() => router.push(href)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') router.push(href)
                  }}
                  className={cn(
                    SCRIPT_ROW,
                    'group cursor-pointer border-b border-gray-100 py-3.5 transition-colors last:border-b-0 hover:bg-gray-50'
                  )}
                >
                  <span className="text-ink truncate font-semibold">
                    {scope.roles.roleLabel(id)}
                  </span>
                  {summariesLoading ? (
                    <Skeleton className="h-4 w-20" />
                  ) : (
                    <span>
                      <FormStatusBadge written={!!s?.script_written} />
                    </span>
                  )}
                  <span
                    className={cn(
                      'text-center text-sm tabular-nums',
                      s?.script_questions ? 'text-ink' : 'text-text-subtle'
                    )}
                  >
                    <span className="text-text-subtle mr-1.5 hidden">
                      Questions
                    </span>
                    {summariesLoading ? '' : s?.script_questions || '—'}
                  </span>
                </div>
              )
            })}
          </div>
        </Card>
      )}
    </div>
  )
}

export function InterviewScriptOpeningClient({
  roleId,
  isChief,
}: {
  roleId: string
  isChief: boolean
}) {
  const toCycle = useCycleHref()
  const scope = useCycleScope(isChief ? 'chief' : 'lead')
  const [status, setStatus] = useState<Status>('saved')
  const [scriptId, setScriptId] = useState('')
  const name = scope.roles.roleLabel(roleId)

  return (
    <div className={PAGE_SHELL}>
      <PageHeader
        back={
          <Breadcrumbs
            items={[
              {
                label: 'Interview script',
                href: toCycle('/cycle/interview-script'),
              },
              { label: name },
            ]}
          />
        }
        title={name}
        subtitle="Interviewers see the main script unless you pick another for their interview on Assign interviewers, e.g. one per discipline. Links are clickable, and you can add images with the image button or by pasting one in."
        actions={
          status !== 'saved' && (
            <span className="text-text-subtle text-xs">Saving…</span>
          )
        }
      />
      {!scope.cycleId ? (
        <LoadingText />
      ) : (
        <>
          <ScriptTabs
            cycleId={scope.cycleId}
            roleId={roleId}
            value={scriptId}
            onChange={setScriptId}
            canEdit={isChief}
          />
          <Script
            key={`${scope.cycleId}:${roleId}:${scriptId}`}
            cycleId={scope.cycleId}
            roleId={roleId}
            scriptId={scriptId || undefined}
            canEdit={isChief}
            onStatus={setStatus}
          />
        </>
      )}
    </div>
  )
}

function bodyOf(f: InterviewScript) {
  return {
    intro_speech: f.intro_speech,
    recording_reminder: f.recording_reminder,
    questions: f.questions,
    closing_note: f.closing_note,
    challenge_intro: f.challenge_intro,
    challenge_tracks: f.challenge_tracks,
    post_interview_checklist: f.post_interview_checklist,
  }
}

const MAIN = ''

// The opening's main script, then named ones; chiefs add, rename and delete named ones here.
function ScriptTabs({
  cycleId,
  roleId,
  value,
  onChange,
  canEdit,
}: {
  cycleId: string
  roleId: string
  value: string
  onChange: (id: string) => void
  canEdit: boolean
}) {
  const { data: scripts = [] } = useInterviewScripts(cycleId, roleId)
  const m = useInterviewScriptMutations(cycleId, roleId)
  const toast = useToast()
  const [naming, setNaming] = useState<'new' | 'rename' | null>(null)
  const [draft, setDraft] = useState('')
  const [deleting, setDeleting] = useState(false)
  const named = scripts.filter((x) => x.name)
  const current = named.find((x) => x.id === value)
  if (named.length === 0 && !canEdit) return null

  async function submit() {
    const name = draft.trim()
    if (!name) return
    try {
      if (naming === 'new') {
        const created = await m.create.mutateAsync({
          name,
          copyFrom: value || undefined,
        })
        onChange(created.id)
      } else if (current) {
        const full = normalizeScript(
          (await getInterviewScriptById(current.id)) as InterviewScript
        )
        await m.update.mutateAsync({
          id: current.id,
          body: { ...bodyOf(full), name },
        })
      }
      setNaming(null)
    } catch (err) {
      toast(apiErrorDetail(err), { variant: 'error' })
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200">
      <UnderlineTabs
        tabs={[
          { id: MAIN, label: 'Main script' },
          ...named.map((x) => ({ id: x.id, label: x.name })),
        ]}
        value={value}
        onChange={onChange}
      />
      {canEdit && (
        <div className="flex items-center gap-2 pb-2">
          {naming ? (
            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                void submit()
              }}
            >
              <Input
                autoFocus
                className="h-8 w-48"
                placeholder={naming === 'new' ? 'e.g. ME, upperclassmen' : ''}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <Button size="sm" type="submit" disabled={!draft.trim()}>
                {naming === 'new' ? 'Create' : 'Rename'}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                type="button"
                onClick={() => setNaming(null)}
              >
                Cancel
              </Button>
            </form>
          ) : (
            <>
              {current && (
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setDraft(current.name)
                      setNaming('rename')
                    }}
                  >
                    <Pencil /> Rename
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setDeleting(true)}
                  >
                    <X /> Delete
                  </Button>
                </>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setDraft('')
                  setNaming('new')
                }}
              >
                <Plus /> New script
              </Button>
            </>
          )}
        </div>
      )}
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${current?.name ?? 'script'}?`}
        description="Interviews using it go back to the main script."
        pending={m.remove.isPending}
        onConfirm={async () => {
          if (!current) return
          try {
            await m.remove.mutateAsync(current.id)
            setDeleting(false)
            onChange(MAIN)
          } catch (err) {
            toast(apiErrorDetail(err), { variant: 'error' })
          }
        }}
      />
    </div>
  )
}

function Script({
  cycleId,
  roleId,
  scriptId,
  canEdit,
  onStatus,
}: {
  cycleId: string
  roleId: string
  scriptId?: string
  canEdit: boolean
  onStatus: (s: Status) => void
}) {
  const main = useInterviewScript(scriptId ? '' : cycleId, roleId)
  const byId = useInterviewScriptById(scriptId)
  const { data: script, isLoading } = scriptId ? byId : main
  const { mutate: saveMain } = useUpdateInterviewScript()
  const { mutate: saveNamed } = useInterviewScriptMutations(
    cycleId,
    roleId
  ).update
  const toast = useToast()
  const queryClient = useQueryClient()
  const [form, setForm] = useState<InterviewScript | null>(null)
  const [savedBody, setSavedBody] = useState('')
  const [editing, setEditing] = useState<SectionId | null>(null)
  const image = useScriptImage(cycleId)

  if (!form && script) {
    setForm(script)
    setSavedBody(JSON.stringify(bodyOf(script)))
  }

  const pending = form ? JSON.stringify(bodyOf(form)) : ''
  const dirty = !!form && pending !== savedBody

  useEffect(() => {
    onStatus(dirty ? 'saving' : 'saved')
    if (!dirty || !form) return
    const callbacks = {
      onSuccess: () => {
        setSavedBody(pending)
        onStatus('saved')
        queryClient.invalidateQueries({
          queryKey: queryKeys.cycles.templateSummary(cycleId),
        })
      },
      onError: (err: unknown) => {
        onStatus('unsaved')
        toast(apiErrorDetail(err), { variant: 'error' })
      },
    }
    const t = setTimeout(() => {
      if (scriptId) saveNamed({ id: scriptId, body: bodyOf(form) }, callbacks)
      else saveMain({ cycleId, roleId, body: bodyOf(form) }, callbacks)
    }, 800)
    return () => clearTimeout(t)
  }, [
    pending,
    dirty,
    form,
    cycleId,
    roleId,
    scriptId,
    saveMain,
    saveNamed,
    onStatus,
    toast,
    queryClient,
  ])

  if (isLoading || !form) return <LoadingText label="Loading script…" />

  function set<K extends keyof InterviewScript>(
    key: K,
    value: InterviewScript[K]
  ) {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev))
  }

  type TextField = 'intro_speech' | 'challenge_intro' | 'closing_note'
  const appendImage = (key: TextField) => (markdown: string) =>
    setForm((prev) =>
      prev ? { ...prev, [key]: withImage(prev[key], markdown) } : prev
    )
  const appendQuestionImage = (i: number) => (markdown: string) =>
    setForm((prev) =>
      prev
        ? {
            ...prev,
            questions: prev.questions.map((q, idx) =>
              idx === i ? { ...q, prompt: withImage(q.prompt, markdown) } : q
            ),
          }
        : prev
    )

  const questions = form.questions
  function setQuestion(i: number, next: InterviewScriptQuestion) {
    set(
      'questions',
      questions.map((q, idx) => (idx === i ? next : q))
    )
  }
  function move(i: number, by: number) {
    const next = [...questions]
    const [q] = next.splice(i, 1)
    next.splice(i + by, 0, q)
    set('questions', next)
  }
  const section = (id: SectionId) => ({
    editing: editing === id,
    onToggle: canEdit
      ? () => setEditing(editing === id ? null : id)
      : undefined,
  })
  const tracks = form.challenge_tracks
  const filledTracks = tracks.filter(
    (t) => t.label || t.followUps.some(Boolean)
  )

  return (
    <div className="flex max-w-3xl flex-col gap-3">
      <Section
        title="Opening"
        {...section('opening')}
        view={
          <>
            <Clamped text={form.intro_speech} lines={3} />
            {form.recording_reminder && (
              <p className="text-text-muted flex items-center gap-1.5 text-xs">
                <Mic size={12} /> {form.recording_reminder}
              </p>
            )}
          </>
        }
      >
        <textarea
          aria-label="Opening speech"
          autoFocus
          className={cn(
            INLINE,
            'text-text-default min-h-32 text-sm leading-relaxed'
          )}
          value={form.intro_speech}
          placeholder="Hi, thanks for coming in…"
          onChange={(e) => set('intro_speech', e.target.value)}
          onPaste={image.onPaste(appendImage('intro_speech'))}
        />
        <ImageButton image={image} onInsert={appendImage('intro_speech')} />
        <label className="flex flex-col gap-0.5 border-t border-gray-100 pt-3">
          <span className="text-text-subtle text-xs">
            Recording reminder, shown before they hit record
          </span>
          <input
            className={cn(INLINE, 'text-sm')}
            value={form.recording_reminder}
            onChange={(e) => set('recording_reminder', e.target.value)}
          />
        </label>
      </Section>

      <Section
        title="Questions"
        count={questions.length}
        {...section('questions')}
        view={
          questions.length === 0 ? null : (
            <ol className="flex flex-col gap-3">
              {questions.map((q, i) => (
                <li key={i} className="flex gap-3 text-sm">
                  <span className="text-text-faint w-5 shrink-0 tabular-nums">
                    {i + 1}.
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col">
                    {q.prompt ? (
                      <ScriptText className="text-ink">{q.prompt}</ScriptText>
                    ) : (
                      <span className="text-ink">Untitled question</span>
                    )}
                    {(q.followUps ?? []).filter(Boolean).map((f, j) => (
                      <span
                        key={j}
                        className="text-text-muted mt-0.5 flex gap-1.5 text-xs"
                      >
                        <CornerDownRight
                          size={12}
                          className="mt-0.5 shrink-0"
                        />
                        {f}
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          )
        }
      >
        <ol className="flex flex-col gap-4">
          {questions.map((q, i) => (
            <li key={i} className="group flex gap-3">
              <span className="text-text-faint w-5 shrink-0 pt-1.5 text-sm tabular-nums">
                {i + 1}.
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex items-start gap-1">
                  <textarea
                    aria-label={`Question ${i + 1}`}
                    className={cn(INLINE, 'text-ink text-sm font-medium')}
                    value={q.prompt}
                    placeholder="Ask something…"
                    onChange={(e) =>
                      setQuestion(i, { ...q, prompt: e.target.value })
                    }
                    onPaste={image.onPaste(appendQuestionImage(i))}
                  />
                  <span className="flex shrink-0 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                    <ImageButton
                      compact
                      image={image}
                      onInsert={appendQuestionImage(i)}
                    />
                    <IconButton
                      label="Move up"
                      disabled={i === 0}
                      onClick={() => move(i, -1)}
                    >
                      <ArrowUp size={14} />
                    </IconButton>
                    <IconButton
                      label="Move down"
                      disabled={i === questions.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      <ArrowDown size={14} />
                    </IconButton>
                    <IconButton
                      label="Remove question"
                      onClick={() =>
                        set(
                          'questions',
                          questions.filter((_, idx) => idx !== i)
                        )
                      }
                    >
                      <X size={14} />
                    </IconButton>
                  </span>
                </div>
                <FollowUps
                  items={q.followUps ?? []}
                  onChange={(followUps) => setQuestion(i, { ...q, followUps })}
                />
              </div>
            </li>
          ))}
        </ol>
        <AddButton
          onClick={() => set('questions', [...questions, { prompt: '' }])}
        >
          Add question
        </AddButton>
      </Section>

      <Section
        title="Code challenge"
        {...section('challenge')}
        view={
          form.challenge_intro || filledTracks.length ? (
            <>
              <Clamped text={form.challenge_intro} lines={2} />
              <div className="grid gap-4 sm:grid-cols-2">
                {filledTracks.map((track, i) => (
                  <div key={i} className="flex flex-col gap-1">
                    <span className="text-ink text-xs font-semibold">
                      {track.label || 'Untitled'}
                    </span>
                    {track.followUps.filter(Boolean).map((f, j) => (
                      <span
                        key={j}
                        className="text-text-muted flex gap-1.5 text-xs"
                      >
                        <CornerDownRight
                          size={12}
                          className="mt-0.5 shrink-0"
                        />
                        {f}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </>
          ) : null
        }
      >
        <textarea
          aria-label="Challenge intro"
          className={cn(INLINE, 'text-text-default text-sm leading-relaxed')}
          value={form.challenge_intro}
          placeholder="Let's talk about your challenge…"
          onChange={(e) => set('challenge_intro', e.target.value)}
          onPaste={image.onPaste(appendImage('challenge_intro'))}
        />
        <ImageButton image={image} onInsert={appendImage('challenge_intro')} />
        {tracks.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {tracks.map((track, i) => (
              <Track
                key={i}
                track={track}
                onChange={(next) =>
                  set(
                    'challenge_tracks',
                    tracks.map((t, idx) => (idx === i ? next : t))
                  )
                }
                onRemove={() =>
                  set(
                    'challenge_tracks',
                    tracks.filter((_, idx) => idx !== i)
                  )
                }
              />
            ))}
          </div>
        )}
        <AddButton
          onClick={() =>
            set('challenge_tracks', [...tracks, { label: '', followUps: [] }])
          }
        >
          Add track
        </AddButton>
      </Section>

      <Section
        title="Closing"
        {...section('closing')}
        view={
          form.closing_note ? (
            <Clamped text={form.closing_note} lines={2} />
          ) : null
        }
      >
        <textarea
          aria-label="Closing note"
          className={cn(INLINE, 'text-text-default text-sm leading-relaxed')}
          value={form.closing_note}
          placeholder="Thanks so much for your time…"
          onChange={(e) => set('closing_note', e.target.value)}
          onPaste={image.onPaste(appendImage('closing_note'))}
        />
        <ImageButton image={image} onInsert={appendImage('closing_note')} />
      </Section>

      <Section
        title="After the interview"
        count={form.post_interview_checklist.length}
        {...section('after')}
        view={
          form.post_interview_checklist.length === 0 ? null : (
            <ul className="flex flex-col gap-1">
              {form.post_interview_checklist.map((item, i) => (
                <li
                  key={i}
                  className="text-ink flex items-center gap-2 text-sm"
                >
                  <span className="size-3 shrink-0 border border-gray-300" />
                  {item}
                </li>
              ))}
            </ul>
          )
        }
      >
        <ListEditor
          items={form.post_interview_checklist}
          onChange={(next) => set('post_interview_checklist', next)}
          placeholder="Upload the recording"
          addLabel="Add item"
        />
      </Section>
    </div>
  )
}

function Section({
  title,
  count,
  editing,
  onToggle,
  view,
  children,
}: {
  title: string
  count?: number
  editing: boolean
  onToggle?: () => void
  view: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <Card className={cn('flex flex-col gap-3', editing && 'border-ink')}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-ink text-sm font-semibold">
          {title}
          {count !== undefined && count > 0 && (
            <span className="text-text-subtle ml-1.5 font-normal tabular-nums">
              {count}
            </span>
          )}
        </h2>
        {onToggle &&
          (editing ? (
            <button
              type="button"
              onClick={onToggle}
              className="bg-ink px-3 py-1 text-xs font-medium text-white"
            >
              Done
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggle}
              className="text-text-muted hover:text-ink flex items-center gap-1 text-xs"
            >
              <Pencil size={12} /> Edit
            </button>
          ))}
      </div>
      {editing
        ? children
        : (view ?? (
            <p className="text-text-subtle text-sm">
              Nothing yet.
              {onToggle && (
                <button
                  type="button"
                  onClick={onToggle}
                  className="text-ink ml-1 underline-offset-2 hover:underline"
                >
                  Add it
                </button>
              )}
            </p>
          ))}
    </Card>
  )
}

function Clamped({ text, lines }: { text: string; lines: 2 | 3 }) {
  const [open, setOpen] = useState(false)
  if (!text) return null
  const long = text.length > (lines === 2 ? 180 : 280) || text.includes('![')
  return (
    <div className="flex flex-col items-start gap-1">
      <ScriptText
        className={cn(
          'text-text-default text-sm leading-relaxed',
          !open && 'overflow-hidden',
          !open && (lines === 2 ? 'max-h-[3.25em]' : 'max-h-[4.875em]')
        )}
      >
        {text}
      </ScriptText>
      {long && (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="text-text-muted hover:text-ink text-xs"
        >
          {open ? 'Show less' : 'Show all'}
        </button>
      )}
    </div>
  )
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="text-text-subtle hover:text-ink p-1 disabled:opacity-30"
    >
      {children}
    </button>
  )
}

function AddButton({
  onClick,
  children,
}: {
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-text-muted hover:text-ink hover:border-ink flex w-full items-center justify-center gap-1.5 border border-dashed border-gray-300 bg-white px-3 py-2.5 text-sm transition-colors"
    >
      <Plus size={14} /> {children}
    </button>
  )
}

function FollowUps({
  items,
  onChange,
}: {
  items: string[]
  onChange: (next: string[]) => void
}) {
  return (
    <div className="flex flex-col gap-1 pl-1">
      {items.map((item, i) => (
        <div key={i} className="flex items-center gap-2">
          <CornerDownRight size={13} className="text-text-faint shrink-0" />
          <input
            aria-label={`Follow-up ${i + 1}`}
            value={item}
            placeholder="A deeper prompt…"
            onChange={(e) =>
              onChange(items.map((x, idx) => (idx === i ? e.target.value : x)))
            }
            className="placeholder:text-text-faint focus:border-ink min-w-0 flex-1 border-b border-transparent bg-transparent py-1 text-sm outline-none hover:border-gray-200"
          />
          <IconButton
            label="Remove follow-up"
            onClick={() => onChange(items.filter((_, idx) => idx !== i))}
          >
            <X size={13} />
          </IconButton>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...items, ''])}
        className="text-text-subtle hover:text-ink flex w-fit items-center gap-1 text-xs"
      >
        <Plus size={12} /> Follow-up
      </button>
    </div>
  )
}

function ListEditor({
  items,
  onChange,
  placeholder,
  addLabel,
}: {
  items: string[]
  onChange: (next: string[]) => void
  placeholder: string
  addLabel: string
}) {
  return (
    <div className="flex flex-col gap-2">
      {items.map((item, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="size-4 shrink-0 border border-gray-300" />
          <input
            aria-label={`Item ${i + 1}`}
            value={item}
            placeholder={placeholder}
            onChange={(e) =>
              onChange(items.map((x, idx) => (idx === i ? e.target.value : x)))
            }
            className={cn(INLINE, 'mx-0 w-auto flex-1 text-sm')}
          />
          <IconButton
            label="Remove item"
            onClick={() => onChange(items.filter((_, idx) => idx !== i))}
          >
            <X size={14} />
          </IconButton>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...items, ''])}
        className="text-text-subtle hover:text-ink flex w-fit items-center gap-1 pt-1 text-xs"
      >
        <Plus size={12} /> {addLabel}
      </button>
    </div>
  )
}

function Track({
  track,
  onChange,
  onRemove,
}: {
  track: InterviewScriptChallengeTrack
  onChange: (next: InterviewScriptChallengeTrack) => void
  onRemove: () => void
}) {
  return (
    <Card className="flex flex-col gap-2">
      <div className="flex items-center gap-1">
        <input
          aria-label="Track name"
          value={track.label}
          placeholder="Track name"
          onChange={(e) => onChange({ ...track, label: e.target.value })}
          className="text-ink focus:border-ink min-w-0 flex-1 border-b border-transparent bg-transparent py-1 text-sm font-semibold outline-none hover:border-gray-200"
        />
        <IconButton label="Remove track" onClick={onRemove}>
          <X size={14} />
        </IconButton>
      </div>
      <FollowUps
        items={track.followUps}
        onChange={(followUps) => onChange({ ...track, followUps })}
      />
    </Card>
  )
}
