'use client'

import { useState } from 'react'
import { useForm, useSelector, type AnyFieldApi } from '@tanstack/react-form'
import { Loader2, Lock, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { SaveIndicator } from '@/components/ui/save-indicator'
import { SectionLabel } from '@/components/ui/section-label'
import type { ReviewQuestion, WrittenReviewDetail } from '@/lib/api/types'
import { useAutosave } from '@/hooks/useAutosave'
import { useUpsertWrittenReview } from '@/lib/queries/written-reviews'
import { cn, formatDate } from '@/lib/utils'
import { PAGE_R } from '@/components/ui/page-shell'
import {
  QuestionField,
  type AnswerValue,
} from '@/app/(portal)/applicant/applications/components/QuestionField'
import { useSettledValue } from '@/app/(portal)/applicant/applications/lib/url'
import {
  isEmptyAnswer,
  reviewAnswerError,
  scoreError,
  visibleError,
} from '@/app/(portal)/applicant/applications/lib/validation'
import { calendarDaysUntil, formatDeadline } from '@/lib/deadline'
import { deadlinePassed } from '@/app/(portal)/(staff)/cycles/[cycleId]/teams/[id]/components/deadline'

function dueLabel(iso: string) {
  const days = calendarDaysUntil(new Date(iso))
  if (days > 1) return `Due in ${days} days`
  if (days === 1) return 'Due tomorrow'
  if (days === 0) return 'Due today'
  return `Overdue by ${-days} ${days === -1 ? 'day' : 'days'}`
}

function initialAnswers(own: WrittenReviewDetail | undefined) {
  const map: Record<string, AnswerValue> = {}
  for (const a of own?.answers ?? []) {
    if (a.score != null) map[a.review_question_id] = { text: String(a.score) }
    else if (a.answer_options?.length) {
      map[a.review_question_id] = { options: a.answer_options }
    } else map[a.review_question_id] = { text: a.answer_text ?? '' }
  }
  return map
}

function ReviewAnswerField({
  field,
  question,
  index,
  reveal,
  disabled,
}: {
  field: AnyFieldApi
  question: ReviewQuestion
  index: number
  reveal: boolean
  disabled: boolean
}) {
  const value = (field.state.value ?? {}) as AnswerValue
  const serialized = JSON.stringify(value)
  const settled = useSettledValue(serialized) === serialized
  return (
    <QuestionField
      question={question}
      index={index}
      value={value}
      onChange={(next) => field.handleChange(next)}
      onBlur={field.handleBlur}
      error={
        disabled
          ? undefined
          : visibleError(
              field,
              settled,
              reveal,
              !isEmptyAnswer(question, value)
            )
      }
      disabled={disabled}
    />
  )
}

export function ReviewForm({
  applicationId,
  reviewQuestions,
  own,
  reviewClosesAt,
  children,
}: {
  applicationId: string
  reviewQuestions: ReviewQuestion[]
  own: WrittenReviewDetail | undefined
  reviewClosesAt?: string
  children?: React.ReactNode
}) {
  const upsert = useUpsertWrittenReview()
  const submitted = !!own?.submitted_at
  const form = useForm({ defaultValues: { answers: initialAnswers(own) } })
  const values = useSelector(form.store, (state) => state.values.answers)
  const [confirming, setConfirming] = useState(false)
  const [editing, setEditing] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const closed = deadlinePassed(reviewClosesAt)
  const locked = submitted && !editing

  const invalid = reviewQuestions.some(
    (q) => !!reviewAnswerError(q, values[q.id])
  )
  const badScore = reviewQuestions.some((q) => !!scoreError(q, values[q.id]))
  const required = reviewQuestions.filter((q) => q.is_required)
  const answeredCount = required.filter(
    (q) => !reviewAnswerError(q, values[q.id])
  ).length

  function answersFor(current: typeof values) {
    return reviewQuestions.map((q) => {
      const v = current[q.id]
      if (q.question_type === 'checkbox') {
        return { review_question_id: q.id, answer_options: v?.options ?? [] }
      }
      if (q.question_type === 'score') {
        return {
          review_question_id: q.id,
          score: v?.text ? Number(v.text) : undefined,
        }
      }
      return { review_question_id: q.id, answer_text: v?.text ?? '' }
    })
  }

  const autosave = useAutosave({
    value: values,
    enabled: !submitted && !badScore,
    save: (current) =>
      upsert.mutateAsync({
        applicationId,
        body: { submit: false, answers: answersFor(current) },
      }),
  })

  async function submit() {
    setSaveError(null)
    autosave.markSaved()
    try {
      await upsert.mutateAsync({
        applicationId,
        body: { submit: true, answers: answersFor(values) },
      })
      setEditing(false)
    } catch {
      setSaveError("Couldn't save your review. Please try again.")
    }
  }

  function cancelEdit() {
    form.reset({ answers: initialAnswers(own) })
    setSaveError(null)
    setEditing(false)
  }

  return (
    <>
      <div
        className={cn('py-6 pl-6 sm:pl-8 lg:flex-1 lg:overflow-y-auto', PAGE_R)}
      >
        <SectionLabel className={reviewClosesAt ? 'mb-1' : 'mb-4'}>
          Your review
        </SectionLabel>
        {reviewClosesAt && !submitted && (
          <p
            className="text-text-muted mb-4 text-xs"
            title={formatDeadline(new Date(reviewClosesAt))}
          >
            {dueLabel(reviewClosesAt)}
          </p>
        )}
        {locked && (
          <div className="border-border bg-muted/40 text-text-muted mb-4 flex items-center gap-2 border px-4 py-3 text-sm">
            <Lock size={14} className="shrink-0" />
            <span className="flex-1">
              You submitted this review on {formatDate(own?.submitted_at)}.
              {closed
                ? ' Reviews are closed.'
                : ' You can edit it until reviews close.'}
            </span>
            {!closed && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditing(true)}
              >
                <Pencil size={14} />
                Edit
              </Button>
            )}
          </div>
        )}
        <div className="flex flex-col gap-4">
          {reviewQuestions.length === 0 ? (
            <p className="text-text-faint text-sm">
              No review questions have been set up for this cycle/role yet.
            </p>
          ) : (
            reviewQuestions.map((q, i) => (
              <form.Field
                key={q.id}
                name={`answers.${q.id}`}
                validators={{
                  onMount: ({ value }) => reviewAnswerError(q, value),
                  onChange: ({ value }) => reviewAnswerError(q, value),
                }}
              >
                {(field) => (
                  <ReviewAnswerField
                    field={field}
                    question={q}
                    index={i}
                    reveal={false}
                    disabled={locked}
                  />
                )}
              </form.Field>
            ))
          )}
          {children}
        </div>
      </div>

      {!locked && (
        <div
          className={cn(
            'flex flex-col items-stretch gap-3 border-t border-gray-200 bg-white py-4 pl-6 sm:flex-row sm:items-center sm:justify-end sm:pl-8',
            PAGE_R
          )}
        >
          <span
            className={cn(
              'text-sm sm:mr-auto',
              invalid ? 'text-text-muted' : 'text-status-open'
            )}
          >
            {invalid
              ? `${answeredCount} of ${required.length} answered`
              : 'Ready to submit'}
          </span>
          {saveError ? (
            <span className="text-destructive text-sm">{saveError}</span>
          ) : (
            !submitted && <SaveIndicator status={autosave.status} />
          )}
          {editing && (
            <Button
              variant="outline"
              onClick={cancelEdit}
              disabled={upsert.isPending}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
          )}
          <Button
            onClick={() => (editing ? void submit() : setConfirming(true))}
            disabled={upsert.isPending || invalid}
            className="w-full sm:w-auto"
          >
            {upsert.isPending && editing ? (
              <>
                <Loader2 className="animate-spin" size={14} />
                Saving…
              </>
            ) : editing ? (
              'Save changes'
            ) : (
              'Submit review'
            )}
          </Button>
        </div>
      )}

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Submit your review?</DialogTitle>
            <DialogDescription>
              You can still edit your answers until reviews close.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)}>
              Keep editing
            </Button>
            <Button
              disabled={upsert.isPending}
              onClick={() => {
                setConfirming(false)
                void submit()
              }}
            >
              Submit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
