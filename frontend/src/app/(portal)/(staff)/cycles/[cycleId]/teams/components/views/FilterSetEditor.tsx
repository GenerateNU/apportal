'use client'

import { useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type {
  InterviewQuestion,
  InterviewSection,
  Question,
} from '@/lib/api/types'
import {
  badRange,
  type InterviewAnswerFilter,
  type ScoreFilter,
  type ViewFilters,
} from '@/lib/candidate-views/config'
import {
  CHOICE_TYPES,
  addFilter,
  buildFilterTargets,
  targetInUse,
  type FilterTarget,
} from '@/lib/candidate-views/filters'
import { RATING_OPTIONS } from '@/lib/interview-ratings'
import { useQuestions } from '@/lib/queries/questions'
import { useCycleTags } from '@/lib/queries/tags'
import { cn } from '@/lib/utils'
import { AddFilterMenu } from './AddFilterMenu'
import { MultiPick } from './MultiPick'
import { RangePicker, scaleOf } from './RangePicker'

type Pending = 'rating' | 'tags' | 'returner'

const RATING_PICKS = [...RATING_OPTIONS]
  .reverse()
  .map((r) => ({ value: r.value, label: r.label }))

const asList = (v: unknown) =>
  Array.isArray(v) ? v.map(String) : v == null || v === '' ? [] : [String(v)]

// A view's filters: one row per filter, each read as a sentence.
export function FilterSetEditor({
  cycleId,
  roleId,
  value,
  onChange,
  sections,
  interviewQuestions,
}: {
  cycleId: string
  roleId: string
  value: ViewFilters
  onChange: (next: ViewFilters) => void
  sections: InterviewSection[]
  interviewQuestions: InterviewQuestion[]
}) {
  const { data: questions = [] } = useQuestions(cycleId, roleId)
  const { data: tags = [] } = useCycleTags(cycleId)
  // Rating, tags and returner rows exist before they have a value, which the config can't hold.
  const [pending, setPending] = useState<ReadonlySet<Pending>>(new Set())
  // The row just added, whose value picker opens straight away.
  const [fresh, setFresh] = useState<string | null>(null)

  const targets = useMemo(
    () =>
      buildFilterTargets({
        interviewQuestions,
        questions,
        sections,
        hasTags: tags.length > 0,
      }),
    [interviewQuestions, questions, sections, tags.length]
  )

  const unpend = (k: Pending) =>
    setPending((p) => new Set([...p].filter((x) => x !== k)))

  function pick(t: FilterTarget) {
    if (t.kind === 'rating' || t.kind === 'tags' || t.kind === 'returner') {
      setPending((p) => new Set([...p, t.kind as Pending]))
      setFresh(t.kind)
      return
    }
    const next = addFilter(value, t)
    setFresh(
      t.kind === 'answer'
        ? `answer:${next.answer_filters.length - 1}`
        : t.kind === 'interview'
          ? `interview:${next.interview_answer_filters.length - 1}`
          : `score:${next.score_filters.length - 1}`
    )
    onChange(next)
  }

  const setAnswer = (i: number, values: string | string[]) =>
    onChange({
      ...value,
      answer_filters: value.answer_filters.map((f, j) =>
        j === i ? { ...f, values } : f
      ),
    })
  const setInterview = (i: number, f: InterviewAnswerFilter) =>
    onChange({
      ...value,
      interview_answer_filters: value.interview_answer_filters.map((x, j) =>
        j === i ? f : x
      ),
    })
  const setScore = (i: number, f: ScoreFilter) =>
    onChange({
      ...value,
      score_filters: value.score_filters.map((x, j) => (j === i ? f : x)),
    })

  const showRating = pending.has('rating') || value.rating_filters.length > 0
  const showTags = pending.has('tags') || value.tag_ids.length > 0
  const showReturner = pending.has('returner') || value.returner !== undefined
  const interviewTargets = targets.filter((t) =>
    t.group.startsWith('Interview')
  )
  const applicationTargets = targets.filter(
    (t) => !t.group.startsWith('Interview')
  )
  const inUse = (t: FilterTarget) => targetInUse(value, t, pending)
  const anyInterview =
    showRating ||
    value.interview_answer_filters.length > 0 ||
    value.score_filters.length > 0
  const anyApplication =
    showTags || showReturner || value.answer_filters.length > 0

  return (
    <div className="grid gap-x-6 gap-y-5 sm:grid-cols-[8rem_minmax(0,1fr)]">
      <GroupLabel title="Interview" hint="Rating, answers and scores" />
      <div className="flex flex-col items-start gap-2">
        {anyInterview && (
          <ul className="flex w-full flex-col gap-1.5">
            {showRating && (
              <Row
                field="Interview rating"
                onRemove={() => {
                  unpend('rating')
                  onChange({ ...value, rating_filters: [] })
                }}
              >
                <Word>is any of</Word>
                <MultiPick
                  label="Ratings"
                  options={RATING_PICKS}
                  value={value.rating_filters}
                  defaultOpen={fresh === 'rating'}
                  onChange={(rating_filters) =>
                    onChange({ ...value, rating_filters })
                  }
                />
              </Row>
            )}

            {value.interview_answer_filters.map((f, i) => {
              const q = interviewQuestions.find((x) => x.id === f.question_id)
              const open = fresh === `interview:${i}`
              return (
                <Row
                  key={`interview:${i}`}
                  field={q?.question_text ?? 'Deleted question'}
                  invalid={badRange(f)}
                  onRemove={() =>
                    onChange({
                      ...value,
                      interview_answer_filters:
                        value.interview_answer_filters.filter(
                          (_, j) => j !== i
                        ),
                    })
                  }
                >
                  {!q ? null : q.question_type === 'score' ? (
                    <RangePicker
                      label={q.question_text}
                      min={f.min}
                      max={f.max}
                      scale={scaleOf(q)}
                      integer
                      autoFocus={open}
                      onChange={(min, max) =>
                        setInterview(i, { question_id: q.id, min, max })
                      }
                    />
                  ) : CHOICE_TYPES.includes(q.question_type) ? (
                    <>
                      <Word>is any of</Word>
                      <MultiPick
                        label={q.question_text}
                        options={(q.options ?? []).map((o) => ({
                          value: o,
                          label: o,
                        }))}
                        value={f.values ?? []}
                        defaultOpen={open}
                        onChange={(values) =>
                          setInterview(i, { question_id: q.id, values })
                        }
                      />
                    </>
                  ) : (
                    <Contains
                      label={q.question_text}
                      value={f.values?.[0] ?? ''}
                      autoFocus={open}
                      onChange={(text) =>
                        setInterview(i, {
                          question_id: q.id,
                          values: text ? [text] : [],
                        })
                      }
                    />
                  )}
                </Row>
              )
            })}

            {value.score_filters.map((f, i) => {
              const id = f.section_ids?.[0]
              const name = id
                ? (sections.find((s) => s.id === id)?.name ?? 'Deleted section')
                : 'Whole interview'
              return (
                <Row
                  key={`score:${i}`}
                  field={`${name} score`}
                  invalid={badRange(f)}
                  onRemove={() =>
                    onChange({
                      ...value,
                      score_filters: value.score_filters.filter(
                        (_, j) => j !== i
                      ),
                    })
                  }
                >
                  <Select
                    value={f.average ? 'avg' : 'total'}
                    onValueChange={(v) =>
                      setScore(i, { ...f, average: v === 'avg' || undefined })
                    }
                  >
                    <SelectTrigger
                      aria-label="Average or total"
                      className="h-8 w-28 bg-white"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="avg">average</SelectItem>
                      <SelectItem value="total">total</SelectItem>
                    </SelectContent>
                  </Select>
                  <RangePicker
                    label={`${name} score`}
                    min={f.min}
                    max={f.max}
                    autoFocus={fresh === `score:${i}`}
                    onChange={(min, max) => setScore(i, { ...f, min, max })}
                  />
                </Row>
              )
            })}
          </ul>
        )}
        <AddFilterMenu
          label="Add interview filter"
          targets={interviewTargets}
          inUse={inUse}
          onPick={pick}
        />
      </div>

      <GroupLabel title="Application" hint="Answers, tags and returner" />
      <div className="flex flex-col items-start gap-2">
        {anyApplication && (
          <ul className="flex w-full flex-col gap-1.5">
            {value.answer_filters.map((f, i) => {
              const ids = [f.question_id, ...(f.question_ids ?? [])]
              const q: Question | undefined = questions.find((x) =>
                ids.includes(x.id)
              )
              const open = fresh === `answer:${i}`
              return (
                <Row
                  key={`answer:${i}`}
                  field={q?.question_text ?? 'Deleted question'}
                  onRemove={() =>
                    onChange({
                      ...value,
                      answer_filters: value.answer_filters.filter(
                        (_, j) => j !== i
                      ),
                    })
                  }
                >
                  {!q ? null : CHOICE_TYPES.includes(q.question_type) ? (
                    <>
                      <Word>is any of</Word>
                      <MultiPick
                        label={q.question_text}
                        options={(q.options ?? []).map((o) => ({
                          value: o,
                          label: o,
                        }))}
                        value={asList(f.values)}
                        defaultOpen={open}
                        onChange={(values) => setAnswer(i, values)}
                      />
                    </>
                  ) : (
                    <Contains
                      label={q.question_text}
                      value={asList(f.values)[0] ?? ''}
                      autoFocus={open}
                      onChange={(text) => setAnswer(i, text)}
                    />
                  )}
                </Row>
              )
            })}

            {showTags && (
              <Row
                field="Tags"
                onRemove={() => {
                  unpend('tags')
                  onChange({ ...value, tag_ids: [] })
                }}
              >
                <Word>include any of</Word>
                <MultiPick
                  label="Tags"
                  options={tags.map((t) => ({ value: t.id, label: t.name }))}
                  value={value.tag_ids}
                  defaultOpen={fresh === 'tags'}
                  onChange={(tag_ids) => onChange({ ...value, tag_ids })}
                />
              </Row>
            )}

            {showReturner && (
              <Row
                field="Returner"
                onRemove={() => {
                  unpend('returner')
                  onChange({ ...value, returner: undefined })
                }}
              >
                <Word>is</Word>
                <Select
                  defaultOpen={fresh === 'returner'}
                  value={
                    value.returner === undefined ? '' : String(value.returner)
                  }
                  onValueChange={(v) =>
                    onChange({ ...value, returner: v === 'true' })
                  }
                >
                  <SelectTrigger
                    aria-label="Returner"
                    className="h-8 w-36 bg-white"
                  >
                    <SelectValue placeholder="Pick…" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">Returning</SelectItem>
                    <SelectItem value="false">First-time</SelectItem>
                  </SelectContent>
                </Select>
              </Row>
            )}
          </ul>
        )}
        <AddFilterMenu
          label="Add application filter"
          targets={applicationTargets}
          inUse={inUse}
          onPick={pick}
        />
      </div>
    </div>
  )
}

function GroupLabel({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="flex flex-col gap-0.5 sm:pt-1.5">
      <span className="text-ink text-sm font-medium">{title}</span>
      <span className="text-text-muted text-xs">{hint}</span>
    </div>
  )
}

function Row({
  field,
  children,
  invalid,
  onRemove,
}: {
  field: string
  children: React.ReactNode
  invalid?: boolean
  onRemove: () => void
}) {
  return (
    <li className="flex flex-col gap-1">
      <div
        className={cn(
          'flex flex-wrap items-center gap-2 border bg-gray-50 py-1.5 pr-1 pl-3 text-sm',
          invalid ? 'border-destructive' : 'border-gray-200'
        )}
      >
        <span title={field} className="text-ink max-w-56 truncate font-medium">
          {field}
        </span>
        {children}
        <span className="flex-1" />
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7"
          aria-label={`Remove ${field} filter`}
          onClick={onRemove}
        >
          <X size={14} />
        </Button>
      </div>
      {invalid && (
        <p className="text-destructive text-xs">
          The lowest score can&apos;t be above the highest.
        </p>
      )}
    </li>
  )
}

const Word = ({ children }: { children: React.ReactNode }) => (
  <span className="text-text-muted">{children}</span>
)

function Contains({
  label,
  value,
  autoFocus,
  onChange,
}: {
  label: string
  value: string
  autoFocus?: boolean
  onChange: (text: string) => void
}) {
  return (
    <>
      <Word>contains</Word>
      <Input
        aria-label={`${label} contains`}
        placeholder="some text"
        autoFocus={autoFocus}
        className="h-8 w-48 bg-white"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </>
  )
}
