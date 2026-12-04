'use client'

import { useMemo, type SetStateAction } from 'react'
import { Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  FilterChips,
  type AnswerFilter,
  type FilterChangeHandler,
} from '@/app/(portal)/(staff)/cycles/[cycleId]/applicants/components/FilterButton'
import { useApplicationFilters } from '@/app/(portal)/(staff)/cycles/[cycleId]/applicants/components/useApplicationFilters'
import {
  chipsFromFilters,
  filtersFromParams,
} from '@/lib/candidate-views/chips'
import type {
  InterviewAnswerFilter,
  ScoreFilter,
  ViewFilters,
} from '@/lib/candidate-views/config'
import type { InterviewQuestion, InterviewSection } from '@/lib/api/types'
import { useCycleTags } from '@/lib/queries/tags'

const WHOLE_FORM = '__total__'
const UNREADABLE = ['url', 'file', 'url_or_file']

const num = (raw: string) => (raw.trim() === '' ? undefined : Number(raw))

export function applyChipChange(
  chips: AnswerFilter[],
  f: AnswerFilter | null,
  action: 'add' | 'update' | 'remove'
) {
  if (!f) return chips
  return action === 'remove'
    ? chips.filter((x) => x.question_id !== f.question_id)
    : action === 'update'
      ? chips.map((x) => (x.question_id === f.question_id ? f : x))
      : [...chips, f]
}

// A view's filters. Application filters reuse the applicants page's chips.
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
  const defaultRoles = useMemo(() => [roleId], [roleId])
  const { data: tags = [] } = useCycleTags(cycleId)
  // Chips come from value; the hook only supplies the questions and paramsFor.
  const filters = useApplicationFilters({
    cycleId,
    defaultRoles,
    filters: [],
    setFilters: () => {},
  })
  const chips = useMemo(
    () => chipsFromFilters(value, { questions: filters.columns, tags }),
    [value, filters.columns, tags]
  )
  const setChips = (u: SetStateAction<AnswerFilter[]>) => {
    const next = typeof u === 'function' ? u(chips) : u
    onChange({ ...value, ...filtersFromParams(filters.paramsFor(next)) })
  }
  const onChipChange: FilterChangeHandler = (f, action) =>
    setChips(applyChipChange(chips, f, action))
  // Until the questions load, a saved answer filter has no chip and would be lost on the next change.
  const loading =
    value.answer_filters.length > 0 && filters.columns.length === 0

  const questions = interviewQuestions.filter(
    (q) => !UNREADABLE.includes(q.question_type)
  )
  const setInterview = (list: InterviewAnswerFilter[]) =>
    onChange({ ...value, interview_answer_filters: list })
  const setScores = (list: ScoreFilter[]) =>
    onChange({ ...value, score_filters: list })

  return (
    <div className="flex flex-col gap-3">
      {loading ? (
        <Skeleton className="h-9 w-full" />
      ) : (
        <FilterChips
          filters={chips}
          columns={filters.columns}
          onFilterChange={onChipChange}
          hasAvailability={false}
          hiddenSpecials={['role', 'stage']}
          tagNames={filters.tagNames}
        />
      )}

      {value.interview_answer_filters.map((f, i) => (
        <InterviewFilterRow
          key={i}
          filter={f}
          questions={questions}
          onChange={(next) =>
            setInterview(
              value.interview_answer_filters.map((x, j) => (j === i ? next : x))
            )
          }
          onRemove={() =>
            setInterview(
              value.interview_answer_filters.filter((_, j) => j !== i)
            )
          }
        />
      ))}

      {value.score_filters.map((f, i) => (
        <ScoreFilterRow
          key={i}
          filter={f}
          sections={sections}
          onChange={(next) =>
            setScores(value.score_filters.map((x, j) => (j === i ? next : x)))
          }
          onRemove={() =>
            setScores(value.score_filters.filter((_, j) => j !== i))
          }
        />
      ))}

      <div className="flex flex-wrap gap-2">
        {questions.length > 0 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              setInterview([
                ...value.interview_answer_filters,
                { question_id: questions[0].id },
              ])
            }
          >
            <Plus size={14} /> Interview answer
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setScores([...value.score_filters, { average: true }])}
        >
          <Plus size={14} /> Interview score
        </Button>
      </div>
    </div>
  )
}

function RemoveButton({
  onClick,
  label,
}: {
  onClick: () => void
  label: string
}) {
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      aria-label={label}
      onClick={onClick}
    >
      <X size={14} />
    </Button>
  )
}

function RangeInputs({
  min,
  max,
  onChange,
  label,
}: {
  min?: number
  max?: number
  onChange: (min?: number, max?: number) => void
  label: string
}) {
  return (
    <span className="flex items-center gap-1.5">
      <Input
        type="number"
        inputMode="decimal"
        aria-label={`${label} minimum`}
        placeholder="Min"
        className="h-9 w-20"
        value={min ?? ''}
        onChange={(e) => onChange(num(e.target.value), max)}
      />
      <span className="text-text-muted text-xs">to</span>
      <Input
        type="number"
        inputMode="decimal"
        aria-label={`${label} maximum`}
        placeholder="Max"
        className="h-9 w-20"
        value={max ?? ''}
        onChange={(e) => onChange(min, num(e.target.value))}
      />
    </span>
  )
}

function InterviewFilterRow({
  filter,
  questions,
  onChange,
  onRemove,
}: {
  filter: InterviewAnswerFilter
  questions: InterviewQuestion[]
  onChange: (f: InterviewAnswerFilter) => void
  onRemove: () => void
}) {
  const q = questions.find((x) => x.id === filter.question_id)
  const choice =
    q && ['multiple_choice', 'checkbox', 'dropdown'].includes(q.question_type)
  const picked = filter.values ?? []
  return (
    <div className="flex flex-wrap items-start gap-2 border border-gray-200 p-2">
      <Select
        value={filter.question_id}
        onValueChange={(id) => onChange({ question_id: id })}
      >
        <SelectTrigger aria-label="Interview question" className="h-9 w-56">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {questions.map((x) => (
            <SelectItem key={x.id} value={x.id}>
              {x.question_text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="min-w-0 flex-1">
        {q?.question_type === 'score' ? (
          <RangeInputs
            label={q.question_text}
            min={filter.min}
            max={filter.max}
            onChange={(min, max) => onChange({ question_id: q.id, min, max })}
          />
        ) : choice ? (
          <span className="flex flex-wrap gap-x-4 gap-y-1.5 pt-2">
            {(q.options ?? []).map((o) => (
              <label key={o} className="flex items-center gap-1.5 text-sm">
                <Checkbox
                  checked={picked.includes(o)}
                  onCheckedChange={(on) =>
                    onChange({
                      question_id: q.id,
                      values: on
                        ? [...picked, o]
                        : picked.filter((v) => v !== o),
                    })
                  }
                />
                {o}
              </label>
            ))}
          </span>
        ) : (
          <Input
            aria-label="Answer contains"
            placeholder="Answer contains…"
            className="h-9"
            value={picked[0] ?? ''}
            onChange={(e) =>
              onChange({
                question_id: filter.question_id,
                values: e.target.value ? [e.target.value] : [],
              })
            }
          />
        )}
      </div>
      <RemoveButton onClick={onRemove} label="Remove interview answer filter" />
    </div>
  )
}

function ScoreFilterRow({
  filter,
  sections,
  onChange,
  onRemove,
}: {
  filter: ScoreFilter
  sections: InterviewSection[]
  onChange: (f: ScoreFilter) => void
  onRemove: () => void
}) {
  const section = filter.section_ids?.[0] ?? WHOLE_FORM
  return (
    <div className="flex flex-wrap items-center gap-2 border border-gray-200 p-2">
      <Select
        value={section}
        onValueChange={(id) =>
          onChange({
            ...filter,
            section_ids: id === WHOLE_FORM ? undefined : [id],
          })
        }
      >
        <SelectTrigger aria-label="Score section" className="h-9 w-48">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={WHOLE_FORM}>Whole interview</SelectItem>
          {sections.map((s) => (
            <SelectItem key={s.id} value={s.id}>
              {s.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={filter.average ? 'avg' : 'total'}
        onValueChange={(v) =>
          onChange({ ...filter, average: v === 'avg' || undefined })
        }
      >
        <SelectTrigger aria-label="Average or total" className="h-9 w-28">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="avg">Average</SelectItem>
          <SelectItem value="total">Total</SelectItem>
        </SelectContent>
      </Select>
      <RangeInputs
        label="Score"
        min={filter.min}
        max={filter.max}
        onChange={(min, max) => onChange({ ...filter, min, max })}
      />
      <span className="flex-1" />
      <RemoveButton onClick={onRemove} label="Remove score filter" />
    </div>
  )
}
