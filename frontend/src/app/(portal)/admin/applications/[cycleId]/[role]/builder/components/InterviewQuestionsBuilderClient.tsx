'use client'

import { useMemo, useState } from 'react'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { ArrowDown, ArrowUp, FolderPlus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SectionLabel } from '@/components/ui/section-label'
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
  QuestionType,
} from '@/lib/api/types'
import {
  useCreateInterviewQuestion,
  useCreateInterviewSection,
  useDeleteInterviewQuestion,
  useDeleteInterviewSection,
  useInterviewForm,
  useReorderInterviewForm,
  useUpdateInterviewQuestion,
  useUpdateInterviewSection,
} from '@/lib/queries/interview-forms'
import {
  DEFAULT_OPTIONS,
  QUESTION_TYPE_META,
  REVIEW_QUESTION_TYPES,
  typeOptionsFor,
} from './constants'
import { QuestionCard } from './QuestionCard'
import { SaveStatusLabel, useSave } from './SaveTracker'

const NO_SECTION = 'none'

type Group = {
  key: string
  section: InterviewSection | null
  questions: InterviewQuestion[]
}

const byOrder = <T extends { display_order: number; created_at: string }>(
  a: T,
  b: T
) =>
  a.display_order - b.display_order || a.created_at.localeCompare(b.created_at)

export function InterviewQuestionsBuilderClient({
  cycleId,
  role,
}: {
  cycleId: string
  role: string
}) {
  const { data: form } = useInterviewForm(cycleId, role)
  const createSection = useCreateInterviewSection()
  const reorder = useReorderInterviewForm(cycleId, role)
  const updateQuestion = useUpdateInterviewQuestion()
  const deleteQuestion = useDeleteInterviewQuestion()
  const createQuestion = useCreateInterviewQuestion()

  async function duplicate(questions: InterviewQuestion[], index: number) {
    const source = questions[index]
    const copy = await createQuestion.mutateAsync({
      cycleId,
      body: {
        role_id: role,
        section_id: source.section_id ?? undefined,
        question_text: `${source.question_text} (copy)`,
        question_type: source.question_type,
        is_required: source.is_required,
        display_order: questions.length,
        options: source.options ?? undefined,
        description: source.description ?? undefined,
        score_min: source.score_min,
        score_max: source.score_max,
        ranked: source.ranked,
      },
    })
    const next = [...questions]
    next.splice(index + 1, 0, copy as InterviewQuestion)
    save(reorder, { questions: next })
  }
  const save = useSave()

  const sections = useMemo(
    () => [...(form?.sections ?? [])].sort(byOrder),
    [form?.sections]
  )
  const groups = useMemo<Group[]>(() => {
    const questions = [...(form?.questions ?? [])].sort(byOrder)
    const known = new Set(sections.map((s) => s.id))
    const inGroup = (id: string | null) =>
      questions.filter((q) =>
        id ? q.section_id === id : !q.section_id || !known.has(q.section_id)
      )
    return [
      ...sections.map((s) => ({
        key: s.id,
        section: s,
        questions: inGroup(s.id),
      })),
      { key: NO_SECTION, section: null, questions: inGroup(null) },
    ]
  }, [form?.questions, sections])
  const empty =
    groups.every((g) => g.questions.length === 0) && !sections.length

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    const group = groups.find((g) =>
      g.questions.some((q) => q.id === active.id)
    )
    if (!group) return
    const from = group.questions.findIndex((q) => q.id === active.id)
    const to = group.questions.findIndex((q) => q.id === over.id)
    if (to === -1) return
    save(reorder, { questions: arrayMove(group.questions, from, to) })
  }

  function moveSection(index: number, delta: number) {
    const target = index + delta
    if (target < 0 || target >= sections.length) return
    save(reorder, { sections: arrayMove(sections, index, target) })
  }

  function addSection() {
    save(createSection, {
      cycleId,
      body: {
        role_id: role,
        name: `Section ${sections.length + 1}`,
        display_order: sections.length,
      },
    })
  }

  function moveToSection(question: InterviewQuestion, key: string) {
    const target = groups.find((g) => g.key === key)
    if (!target || target.questions.some((q) => q.id === question.id)) return
    const display_order = target.questions.length
    save(updateQuestion, {
      id: question.id,
      body: target.section
        ? { section_id: target.section.id, display_order }
        : { clear_section: true, display_order },
    })
  }

  return (
    <div className="grid flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[280px_1fr] lg:overflow-hidden">
      <aside className="flex flex-col gap-4 border-b border-gray-100 bg-white p-4 lg:overflow-y-auto lg:border-r lg:border-b-0">
        <Button
          variant="outline"
          onClick={addSection}
          disabled={createSection.isPending}
        >
          <FolderPlus />
          Add section
        </Button>
        <FormOutline groups={groups} />
      </aside>

      <div className="overflow-y-auto bg-gray-50 p-4 sm:p-6 lg:p-10">
        <div className="pointer-events-none sticky top-0 z-10 -mb-6 flex justify-end">
          <SaveStatusLabel />
        </div>
        <div className="mx-auto flex max-w-2xl flex-col gap-8">
          {empty ? (
            <StartCard
              onAddSection={addSection}
              adding={createSection.isPending}
            />
          ) : (
            <ScoreSummary groups={groups} />
          )}
          <DndContext
            id="interviewquestionsbuilderclient-928"
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            {groups.map((group, index) => (
              <section key={group.key} className="flex flex-col gap-4">
                {group.section ? (
                  <SectionHeader
                    section={group.section}
                    count={group.questions.length}
                    first={index === 0}
                    last={index === sections.length - 1}
                    onMove={(delta) => moveSection(index, delta)}
                  />
                ) : (
                  sections.length > 0 && (
                    <SectionLabel as="h3">Not in a section</SectionLabel>
                  )
                )}
                <SortableContext
                  items={group.questions.map((q) => q.id)}
                  strategy={verticalListSortingStrategy}
                >
                  {group.questions.map((question, index) => (
                    <QuestionCard
                      key={question.id}
                      question={question}
                      allowDescription
                      typeOptions={typeOptionsFor(question.question_type)}
                      onDuplicate={() => duplicate(group.questions, index)}
                      rankedLabel="Count toward score"
                      rankedHint="Adds to this section's score and the total shown when comparing candidates."
                      footer={
                        sections.length > 0 && (
                          <SectionPicker
                            value={group.key}
                            sections={sections}
                            onChange={(key) => moveToSection(question, key)}
                          />
                        )
                      }
                      onUpdate={(body) =>
                        save(updateQuestion, {
                          id: question.id,
                          body: {
                            question_text: body.question_text,
                            question_type: body.question_type,
                            is_required: body.is_required,
                            options: body.options,
                            description: body.description,
                            clear_description: body.clear_description,
                            score_min: body.score_min,
                            score_max: body.score_max,
                            ranked: body.ranked,
                          },
                        })
                      }
                      onDelete={() => save(deleteQuestion, { id: question.id })}
                    />
                  ))}
                </SortableContext>
                <AddQuestionBar
                  cycleId={cycleId}
                  role={role}
                  sectionId={group.section?.id}
                  nextOrder={group.questions.length}
                />
              </section>
            ))}
          </DndContext>
        </div>
      </div>
    </div>
  )
}

function StartCard({
  onAddSection,
  adding,
}: {
  onAddSection: () => void
  adding: boolean
}) {
  return (
    <div className="flex flex-col items-center gap-4 border border-gray-200 bg-white px-6 py-10 text-center">
      <div>
        <p className="text-ink text-lg font-semibold">
          Start your interview form
        </p>
        <p className="text-text-muted text-sm">
          Group questions into sections like Behavioral and Technical. Each
          section&apos;s score questions add up to its own score.
        </p>
      </div>
      <Button onClick={onAddSection} disabled={adding}>
        <FolderPlus />
        Add a section
      </Button>
      <p className="text-text-faint text-sm">
        Or add questions without a section below.
      </p>
    </div>
  )
}

function SectionHeader({
  section,
  count,
  first,
  last,
  onMove,
}: {
  section: InterviewSection
  count: number
  first: boolean
  last: boolean
  onMove: (delta: number) => void
}) {
  const updateSection = useUpdateInterviewSection()
  const deleteSection = useDeleteInterviewSection()
  const save = useSave()
  const [prevName, setPrevName] = useState(section.name)
  const [name, setName] = useState(section.name)
  const [confirming, setConfirming] = useState(false)
  if (section.name !== prevName) {
    setPrevName(section.name)
    setName(section.name)
  }

  function commitName() {
    const trimmed = name.trim()
    if (!trimmed) {
      setName(section.name)
      return
    }
    if (trimmed !== section.name) {
      save(updateSection, { id: section.id, body: { name: trimmed } })
    }
  }

  function remove(deleteQuestions: boolean) {
    setConfirming(false)
    save(deleteSection, { id: section.id, deleteQuestions })
  }

  return (
    <div className="flex flex-col gap-2 border-b-2 border-gray-200 pb-2">
      <div className="flex items-center gap-2">
        <input
          aria-label="Section name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          className="text-ink min-w-0 flex-1 rounded-md border border-transparent px-1.5 py-1 text-xl font-semibold outline-none hover:border-gray-200 focus:border-gray-300"
        />
        <IconButton
          label="Move section up"
          disabled={first}
          onClick={() => onMove(-1)}
        >
          <ArrowUp className="h-4 w-4" />
        </IconButton>
        <IconButton
          label="Move section down"
          disabled={last}
          onClick={() => onMove(1)}
        >
          <ArrowDown className="h-4 w-4" />
        </IconButton>
        <IconButton
          label="Delete section"
          onClick={() => (count === 0 ? remove(false) : setConfirming(true))}
        >
          <Trash2 className="h-4 w-4" />
        </IconButton>
      </div>
      {confirming && (
        <div className="flex flex-wrap items-center gap-2 border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          <span className="mr-auto">
            Delete this section and its {count} question
            {count === 1 ? '' : 's'}?
          </span>
          <Button size="sm" variant="outline" onClick={() => remove(false)}>
            Keep questions
          </Button>
          <Button size="sm" variant="destructive" onClick={() => remove(true)}>
            Delete questions
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setConfirming(false)}
          >
            Cancel
          </Button>
        </div>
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
      className="text-text-faint hover:text-text-subtle rounded-md p-1.5 hover:bg-gray-100 disabled:opacity-30"
    >
      {children}
    </button>
  )
}

function SectionPicker({
  value,
  sections,
  onChange,
}: {
  value: string
  sections: InterviewSection[]
  onChange: (key: string) => void
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        aria-label="Section"
        className="h-8 w-auto gap-2 px-2.5 text-sm"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {sections.map((s) => (
          <SelectItem key={s.id} value={s.id}>
            {s.name}
          </SelectItem>
        ))}
        <SelectItem value={NO_SECTION}>No section</SelectItem>
      </SelectContent>
    </Select>
  )
}

function AddQuestionBar({
  cycleId,
  role,
  sectionId,
  nextOrder,
}: {
  cycleId: string
  role: string
  sectionId?: string
  nextOrder: number
}) {
  const createQuestion = useCreateInterviewQuestion()
  const save = useSave()

  function add(type: QuestionType) {
    save(createQuestion, {
      cycleId,
      body: {
        role_id: role,
        section_id: sectionId,
        question_text: 'Untitled question',
        question_type: type,
        is_required: true,
        display_order: nextOrder,
        options: QUESTION_TYPE_META[type].hasOptions
          ? DEFAULT_OPTIONS
          : undefined,
      },
    })
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-text-subtle mr-1 text-sm">Add</span>
      {REVIEW_QUESTION_TYPES.map((type) => {
        const meta = QUESTION_TYPE_META[type]
        const Icon = meta.icon
        return (
          <button
            key={type}
            type="button"
            onClick={() => add(type)}
            disabled={createQuestion.isPending}
            className="text-text-secondary hover:border-ink flex items-center gap-1.5 border border-gray-200 bg-white px-2.5 py-1.5 text-sm transition-colors disabled:opacity-60"
          >
            <Icon className="text-text-subtle h-4 w-4" />
            {meta.label}
          </button>
        )
      })}
    </div>
  )
}

function scoredOf(questions: InterviewQuestion[]) {
  return questions.filter(
    (q) => q.question_type === 'score' && q.ranked && q.score_max != null
  )
}

function ScoreSummary({ groups }: { groups: Group[] }) {
  const rows = groups
    .map((g) => {
      const scored = scoredOf(g.questions)
      return {
        key: g.key,
        name: g.section?.name ?? 'Not in a section',
        count: scored.length,
        max: scored.reduce((sum, q) => sum + (q.score_max ?? 0), 0),
      }
    })
    .filter((r) => r.count > 0)

  if (rows.length === 0) {
    return (
      <div className="border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        Nothing is scored yet. Add a score question and keep{' '}
        <span className="font-medium">Count toward score</span> on.
      </div>
    )
  }
  const total = rows.reduce((sum, r) => sum + r.max, 0)
  return (
    <div className="flex flex-wrap gap-x-6 gap-y-1 border border-gray-200 bg-white px-4 py-3 text-sm">
      {rows.map((r) => (
        <span key={r.key}>
          <span className="text-ink font-medium">{r.name}</span>
          <span className="text-text-muted">
            {' '}
            out of {r.max} ({r.count} question{r.count === 1 ? '' : 's'})
          </span>
        </span>
      ))}
      {rows.length > 1 && (
        <span>
          <span className="text-ink font-medium">Total</span>
          <span className="text-text-muted"> out of {total}</span>
        </span>
      )}
    </div>
  )
}

function FormOutline({ groups }: { groups: Group[] }) {
  function jump(id: string) {
    document
      .getElementById(`question-${id}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
  const visible = groups.filter((g) => g.section || g.questions.length > 0)
  if (visible.length === 0) {
    return <p className="text-text-faint px-3 text-sm">No questions yet.</p>
  }
  return (
    <div className="flex flex-col gap-4">
      {visible.map((g) => (
        <div key={g.key}>
          <SectionLabel as="p" className="mb-1 px-3">
            {g.section?.name ?? 'Not in a section'}
          </SectionLabel>
          {g.questions.length === 0 ? (
            <p className="text-text-faint px-3 text-sm">Empty</p>
          ) : (
            g.questions.map((q) => {
              const Icon = QUESTION_TYPE_META[q.question_type].icon
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => jump(q.id)}
                  className="text-text-secondary hover:text-text-default flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-left text-sm transition-colors hover:bg-gray-100"
                >
                  <Icon className="text-text-subtle h-4 w-4 shrink-0" />
                  <span className="truncate">
                    {q.question_text || 'Untitled question'}
                  </span>
                </button>
              )
            })
          )}
        </div>
      ))}
    </div>
  )
}
