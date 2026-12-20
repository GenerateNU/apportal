'use client'

import { useState } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Copy, GripVertical, Info, Plus, Trash2, X } from 'lucide-react'
import { Tooltip } from '@/components/Tooltip'
import type { QuestionType } from '@/lib/api/types'
import { Card } from '@/components/ui/card'
import { DEFAULT_OPTIONS, QUESTION_TYPE_META } from './constants'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select'

// Structural shape QuestionCard actually needs — satisfied by both the
// applicant-facing Question and the reviewer-facing ReviewQuestion types, so
// this one component edits either. page_title is optional because
// ReviewQuestion doesn't have the concept at all (allowPageBreak is false
// wherever a ReviewQuestion is passed in); description is optional for the
// mirror-image reason, so Question passes allowDescription={false}.
export type QuestionCardQuestion = {
  id: string
  question_text: string
  question_type: QuestionType
  is_required: boolean
  options: string[] | null
  role_id: string | null
  page_title?: string
  description?: string | null
  score_min?: number
  score_max?: number
  ranked?: boolean
  max_words?: number | null
  show_as_tag?: boolean
}

export type QuestionCardUpdateBody = {
  question_text?: string
  question_type?: QuestionType
  is_required?: boolean
  options?: string[]
  page_title?: string
  clear_page_title?: boolean
  description?: string
  clear_description?: boolean
  score_min?: number
  score_max?: number
  ranked?: boolean
  max_words?: number
  clear_max_words?: boolean
  show_as_tag?: boolean
}

export function QuestionCard({
  question,
  allowDescription = false,
  allowWordLimit = false,
  allowTag = false,
  rankedLabel,
  rankedHint,
  footer,
  typeOptions,
  onUpdate,
  onDelete,
  onDuplicate,
}: {
  question: QuestionCardQuestion
  // Only review questions carry help text; the applicant form's builder
  // leaves this off.
  allowDescription?: boolean
  allowWordLimit?: boolean
  allowTag?: boolean
  rankedLabel?: string
  rankedHint?: string
  footer?: React.ReactNode
  typeOptions?: QuestionType[]
  onUpdate: (body: QuestionCardUpdateBody) => void
  onDelete: () => void
  onDuplicate?: () => void
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: question.id })

  const [confirmingDelete, setConfirmingDelete] = useState(false)

  // Seed the editable fields from props, then resync during render whenever the
  // persisted value changes (e.g. after an edit invalidates the list and it
  // refetches) so the card never shows stale text/options. Comparing options by
  // value — not array identity — avoids clobbering in-progress edits on refetches
  // that returned the same content with a fresh array reference.
  // https://react.dev/learn/you-might-not-need-an-effect
  const persistedOptions = question.options ?? []
  // Single-line inputs never contain a newline, so this is a collision-safe join.
  const persistedOptionsKey = persistedOptions.join('\n')

  const [prevText, setPrevText] = useState(question.question_text)
  const [text, setText] = useState(question.question_text)
  if (question.question_text !== prevText) {
    setPrevText(question.question_text)
    setText(question.question_text)
  }

  const [prevOptionsKey, setPrevOptionsKey] = useState(persistedOptionsKey)
  const [options, setOptions] = useState(persistedOptions)
  if (persistedOptionsKey !== prevOptionsKey) {
    setPrevOptionsKey(persistedOptionsKey)
    setOptions(persistedOptions)
  }

  const persistedDescription = question.description ?? ''
  const [prevDescription, setPrevDescription] = useState(persistedDescription)
  const [description, setDescription] = useState(persistedDescription)
  if (persistedDescription !== prevDescription) {
    setPrevDescription(persistedDescription)
    setDescription(persistedDescription)
  }

  const meta = QUESTION_TYPE_META[question.question_type]
  const Icon = meta.icon

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  function commitText() {
    const trimmed = text.trim()
    if (!trimmed) {
      setText(question.question_text)
      return
    }
    if (trimmed !== question.question_text) {
      onUpdate({ question_text: trimmed })
    }
  }

  function commitDescription() {
    const trimmed = description.trim()
    if (trimmed === persistedDescription) return
    onUpdate(trimmed ? { description: trimmed } : { clear_description: true })
  }

  function toggleRequired() {
    onUpdate({ is_required: !question.is_required })
  }

  function commitOptions(next: string[]) {
    onUpdate({ options: next })
  }

  function focusOption(index: number) {
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLInputElement>(
        `#question-${question.id} [data-option="${index}"]`
      )
      el?.focus()
      el?.select()
    })
  }

  function addOption(after = options.length - 1) {
    const next = [...options]
    next.splice(after + 1, 0, `Option ${options.length + 1}`)
    setOptions(next)
    commitOptions(next)
    focusOption(after + 1)
  }

  function pasteOptions(index: number, pasted: string) {
    const lines = pasted
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
    if (lines.length < 2) return false
    const next = [...options]
    next.splice(index, 1, ...lines)
    setOptions(next)
    commitOptions(next)
    return true
  }

  function changeType(next: QuestionType) {
    if (next === question.question_type) return
    const needsOptions = QUESTION_TYPE_META[next].hasOptions
    onUpdate({
      question_type: next,
      ...(needsOptions && options.length === 0
        ? { options: DEFAULT_OPTIONS }
        : {}),
    })
  }

  function removeOption(index: number) {
    if (options.length <= 1) return
    const next = options.filter((_, i) => i !== index)
    setOptions(next)
    commitOptions(next)
  }

  function editOption(index: number, value: string) {
    setOptions((prev) => prev.map((o, i) => (i === index ? value : o)))
  }

  function commitOptionsOnBlur() {
    const persisted = question.options ?? []
    const changed =
      options.length !== persisted.length ||
      options.some((o, i) => o !== persisted[i])
    if (changed) {
      commitOptions(options)
    }
  }

  const takesWordLimit =
    allowWordLimit &&
    (question.question_type === 'short_answer' ||
      question.question_type === 'long_answer')
  const [prevMaxWords, setPrevMaxWords] = useState(question.max_words ?? null)
  const [maxWordsDraft, setMaxWordsDraft] = useState(
    question.max_words ? String(question.max_words) : ''
  )
  if ((question.max_words ?? null) !== prevMaxWords) {
    setPrevMaxWords(question.max_words ?? null)
    setMaxWordsDraft(question.max_words ? String(question.max_words) : '')
  }

  function commitMaxWords() {
    const n = Math.floor(Number(maxWordsDraft))
    if (!maxWordsDraft.trim() || !Number.isFinite(n) || n < 1) {
      setMaxWordsDraft('')
      if (question.max_words) onUpdate({ clear_max_words: true })
      return
    }
    const capped = Math.min(n, 5000)
    setMaxWordsDraft(String(capped))
    if (capped !== question.max_words) onUpdate({ max_words: capped })
  }

  function handleDelete() {
    if (!confirmingDelete) {
      setConfirmingDelete(true)
      return
    }
    onDelete()
  }

  return (
    <Card
      id={`question-${question.id}`}
      ref={setNodeRef}
      style={style}
      padding="none"
      className="px-4 py-4 sm:px-6 sm:py-5"
    >
      <div className="flex items-start gap-3">
        <button
          type="button"
          aria-label="Drag to reorder"
          className="text-text-faint hover:text-text-subtle mt-1 cursor-grab touch-none rounded-md p-1 hover:bg-gray-100 active:cursor-grabbing"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-5 w-5" />
        </button>

        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <input
            value={text}
            onChange={(event) => setText(event.target.value)}
            onBlur={commitText}
            placeholder="Untitled question"
            className="text-text-default w-full rounded-md border border-transparent px-1.5 py-1 text-lg font-medium outline-none hover:border-gray-200 focus:border-gray-300"
          />

          {allowDescription && (
            <textarea
              aria-label="Help text"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              onBlur={commitDescription}
              placeholder="Add help text (optional, supports Markdown)"
              rows={2}
              className="text-text-muted -mt-1 w-full resize-y rounded-md border border-transparent px-1.5 py-1 text-sm outline-none hover:border-gray-200 focus:border-gray-300"
            />
          )}

          {takesWordLimit && (
            <label className="text-text-subtle flex w-fit items-center gap-1.5 text-sm">
              <input
                type="number"
                min={1}
                max={5000}
                inputMode="numeric"
                value={maxWordsDraft}
                onChange={(e) => setMaxWordsDraft(e.target.value)}
                onBlur={commitMaxWords}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                }}
                onWheel={(e) => e.currentTarget.blur()}
                placeholder="No word limit"
                aria-label="Word limit"
                style={{ width: maxWordsDraft ? '4.5rem' : '7.5rem' }}
                className="text-ink placeholder:text-text-subtle [appearance:textfield] border-b border-dashed border-gray-300 bg-transparent px-0.5 py-0.5 text-sm tabular-nums outline-none hover:border-gray-400 focus:border-solid focus:border-gray-500 [&::-webkit-inner-spin-button]:appearance-none"
              />
              {maxWordsDraft && <span>words max</span>}
            </label>
          )}

          {question.question_type === 'score' &&
            question.score_min != null &&
            question.score_max != null && (
              <ScoreScaleEditor
                min={question.score_min}
                max={question.score_max}
                ranked={question.ranked ?? true}
                rankedLabel={rankedLabel}
                rankedHint={rankedHint}
                onUpdate={onUpdate}
              />
            )}

          {meta.hasOptions && (
            <div className="flex flex-col gap-2">
              {options.map((option, index) => (
                <div key={index} className="flex items-center gap-2.5">
                  {question.question_type !== 'dropdown' && (
                    <span
                      className={
                        question.question_type === 'checkbox'
                          ? 'h-4 w-4 shrink-0 rounded-sm border border-gray-300'
                          : 'h-4 w-4 shrink-0 rounded-full border border-gray-300'
                      }
                    />
                  )}
                  <input
                    aria-label={`Option ${index + 1}`}
                    data-option={index}
                    value={option}
                    onChange={(event) => editOption(index, event.target.value)}
                    onBlur={commitOptionsOnBlur}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        addOption(index)
                      }
                    }}
                    onPaste={(event) => {
                      if (
                        pasteOptions(index, event.clipboardData.getData('text'))
                      )
                        event.preventDefault()
                    }}
                    className="text-text-secondary w-full rounded-md border border-transparent px-1.5 py-1 text-base outline-none hover:border-gray-200 focus:border-gray-300"
                  />
                  <button
                    type="button"
                    aria-label="Remove option"
                    onClick={() => removeOption(index)}
                    disabled={options.length <= 1}
                    className="text-text-faint hover:text-text-subtle rounded-md p-1 opacity-60 hover:bg-gray-100 hover:opacity-100 disabled:opacity-30"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => addOption()}
                className="text-text-subtle hover:text-text-secondary flex items-center gap-1.5 self-start rounded-md px-2 py-1.5 text-base hover:bg-gray-100"
              >
                <Plus className="h-4 w-4" />
                Add option
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="text-text-subtle -mx-4 mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-4 pt-3 text-sm sm:-mx-6 sm:px-6">
        <div className="flex items-center gap-3">
          {typeOptions ? (
            <Select value={question.question_type} onValueChange={changeType}>
              <SelectTrigger
                aria-label="Question type"
                className="h-8 w-auto gap-2 border-transparent px-2 text-sm shadow-none hover:border-gray-200"
              >
                <Icon className="h-4 w-4" />
                {meta.label}
              </SelectTrigger>
              <SelectContent>
                {typeOptions.map((t) => {
                  const TypeIcon = QUESTION_TYPE_META[t].icon
                  return (
                    <SelectItem key={t} value={t}>
                      <span className="flex items-center gap-2">
                        <TypeIcon className="h-4 w-4 shrink-0" />
                        {QUESTION_TYPE_META[t].label}
                      </span>
                    </SelectItem>
                  )
                })}
              </SelectContent>
            </Select>
          ) : (
            <span className="flex items-center gap-2">
              <Icon className="h-4 w-4" />
              {meta.label}
            </span>
          )}
          {!question.role_id && (
            <span className="bg-chip-8-bg text-chip-8-text rounded-md px-2 py-1 text-sm font-medium">
              All roles
            </span>
          )}
          {footer}
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {confirmingDelete && question.page_title && (
            <span className="max-w-xs text-xs text-red-600">
              This question starts a page (&quot;{question.page_title}&quot;).
              Deleting it will merge this page into the previous one.
            </span>
          )}
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={question.is_required}
              onChange={toggleRequired}
              className="accent-ink h-3.5 w-3.5"
            />
            Required
          </label>
          {allowTag && (
            <Tooltip label="Show the answer next to the applicant's name, e.g. pronouns or graduation semester">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={!!question.show_as_tag}
                  onChange={() =>
                    onUpdate({ show_as_tag: !question.show_as_tag })
                  }
                  className="accent-ink h-3.5 w-3.5"
                />
                Show as tag
              </label>
            </Tooltip>
          )}
          {onDuplicate && (
            <Tooltip label="Duplicate">
              <button
                type="button"
                aria-label="Duplicate question"
                onClick={onDuplicate}
                className="text-text-faint hover:text-text-subtle rounded-md p-1.5 hover:bg-gray-100"
              >
                <Copy className="h-4 w-4" />
              </button>
            </Tooltip>
          )}
          <button
            type="button"
            aria-label={confirmingDelete ? 'Confirm delete' : 'Delete question'}
            onClick={handleDelete}
            onBlur={() => setConfirmingDelete(false)}
            className={
              confirmingDelete
                ? 'rounded-md p-1.5 text-red-600 hover:bg-red-50'
                : 'text-text-faint hover:text-text-subtle rounded-md p-1.5 hover:bg-gray-100'
            }
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    </Card>
  )
}

function ScoreScaleEditor({
  min,
  max,
  ranked,
  rankedLabel = 'Use for ranking',
  rankedHint = 'Applicants are ranked by the average of these scores when you choose who advances.',
  onUpdate,
}: {
  min: number
  max: number
  ranked: boolean
  rankedLabel?: string
  rankedHint?: string
  onUpdate: (body: QuestionCardUpdateBody) => void
}) {
  return (
    <div className="text-text-subtle flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
      <span>
        Scale {min}–{max}
      </span>
      <label className="flex items-center gap-1.5">
        <input
          type="checkbox"
          checked={ranked}
          onChange={(e) => onUpdate({ ranked: e.target.checked })}
          className="accent-ink h-3.5 w-3.5"
        />
        {rankedLabel}
        <Tooltip label={rankedHint}>
          <Info size={13} className="text-text-faint" />
        </Tooltip>
      </label>
    </div>
  )
}
