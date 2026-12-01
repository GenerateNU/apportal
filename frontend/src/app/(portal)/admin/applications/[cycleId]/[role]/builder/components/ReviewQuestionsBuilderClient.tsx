'use client'

import { SaveStatusLabel, useSave } from './SaveTracker'
import { useState } from 'react'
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
import type { ReviewQuestion } from '@/lib/api/types'
import {
  useDeleteReviewQuestion,
  useReorderReviewQuestions,
  useCreateReviewQuestion,
  useReviewQuestions,
  useUpdateReviewQuestion,
} from '@/lib/queries/review-questions'
import { QuestionCard } from './QuestionCard'
import { typeOptionsFor } from './constants'
import { QuestionOutline } from './QuestionOutline'
import { ReviewBlockPalette } from './ReviewBlockPalette'

// The rubric a lead fills out when reviewing an application — same editing
// UI as the application-questions builder (drag-reorder QuestionCards + a
// palette to add new ones), minus the template/status/deadline concepts that
// only make sense for the applicant-facing form, and minus page breaks
// (review forms are a single short list). Live preview is handled by the
// parent FormBuilderClient, which swaps this component out for <LivePreview
// kind="review" /> — same toggle as the application form's preview.
export function ReviewQuestionsBuilderClient({
  cycleId,
  role,
}: {
  cycleId: string
  role: string
}) {
  const { data: questions = [] } = useReviewQuestions(cycleId, role)
  const updateReviewQuestion = useUpdateReviewQuestion()
  const deleteReviewQuestion = useDeleteReviewQuestion()
  const reorderReviewQuestions = useReorderReviewQuestions(cycleId, role)
  const createReviewQuestion = useCreateReviewQuestion()
  const save = useSave()

  // Mirrors the fetched list locally so drag reordering feels instant —
  // same render-time resync pattern as FormBuilderClient's `order` state.
  const [prevQuestions, setPrevQuestions] = useState(questions)
  const [order, setOrder] = useState<ReviewQuestion[]>(questions)
  if (questions !== prevQuestions) {
    setPrevQuestions(questions)
    setOrder(questions)
  }

  const sensors = useSensors(
    // Distance threshold lets taps and touch-scrolls through the handle work.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  async function duplicate(index: number) {
    const source = order[index]
    const copy = await createReviewQuestion.mutateAsync({
      cycleId,
      body: {
        role_id: role,
        question_text: `${source.question_text} (copy)`,
        question_type: source.question_type,
        is_required: source.is_required,
        display_order: order.length,
        options: source.options ?? undefined,
        description: source.description ?? undefined,
        score_min: source.score_min,
        score_max: source.score_max,
        ranked: source.ranked,
      },
    })
    const next = [...order]
    next.splice(index + 1, 0, copy as ReviewQuestion)
    setOrder(next)
    save(reorderReviewQuestions, { ordered: next })
  }
  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return

    const oldIndex = order.findIndex((q) => q.id === active.id)
    const newIndex = order.findIndex((q) => q.id === over.id)
    if (oldIndex === -1 || newIndex === -1) return

    const previous = order
    const reordered = arrayMove(order, oldIndex, newIndex)
    setOrder(reordered)

    save(
      reorderReviewQuestions,
      { ordered: reordered },
      { onError: () => setOrder(previous) }
    )
  }

  return (
    <div className="grid flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[280px_1fr] lg:overflow-hidden">
      <aside className="flex flex-col border-b border-gray-100 bg-white lg:overflow-y-auto lg:border-r lg:border-b-0">
        <div className="p-4">
          <ReviewBlockPalette
            cycleId={cycleId}
            role={role}
            nextOrder={order.length}
          />
        </div>
        <div className="flex-1 border-t border-gray-100 p-4">
          <QuestionOutline questions={order} />
        </div>
      </aside>

      <div className="overflow-y-auto bg-gray-50 p-4 sm:p-6 lg:p-10">
        <div className="pointer-events-none sticky top-0 z-10 -mb-6 flex justify-end">
          <SaveStatusLabel />
        </div>
        <div className="mx-auto flex max-w-2xl flex-col gap-4">
          {order.length > 0 && <RankingSummary questions={order} />}
          <DndContext
            id="reviewquestionsbuilderclient-624"
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={order.map((q) => q.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="flex flex-col gap-4">
                {order.map((question, index) => (
                  <QuestionCard
                    key={question.id}
                    question={question}
                    allowDescription
                    typeOptions={typeOptionsFor(question.question_type)}
                    onDuplicate={() => duplicate(index)}
                    onUpdate={(body) =>
                      save(updateReviewQuestion, {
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
                    onDelete={() =>
                      save(deleteReviewQuestion, { id: question.id })
                    }
                  />
                ))}
                {order.length === 0 && (
                  <ReviewBlockPalette
                    cycleId={cycleId}
                    role={role}
                    nextOrder={0}
                    variant="start"
                    title="Start your review form"
                    hint="Add what reviewers answer for each applicant. A score question can count toward the ranking."
                  />
                )}
              </div>
            </SortableContext>
          </DndContext>
        </div>
      </div>
    </div>
  )
}
function RankingSummary({ questions }: { questions: ReviewQuestion[] }) {
  const ranked = questions.filter(
    (q) => q.question_type === 'score' && q.ranked
  )
  if (ranked.length === 0) {
    return (
      <div className="border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        Nothing is used for ranking yet. Add a score question and turn on{' '}
        <span className="font-medium">Use for ranking</span>.
      </div>
    )
  }
  const scales = new Set(ranked.map((q) => `${q.score_min}–${q.score_max}`))
  return (
    <div className="border border-gray-200 bg-white px-4 py-3 text-sm">
      <span className="text-text-muted">Applicants are ranked by </span>
      <span className="text-ink font-medium">
        {ranked.map((q) => q.question_text || 'Untitled').join(' + ')}
      </span>
      {scales.size === 1 && (
        <span className="text-text-muted"> ({[...scales][0]})</span>
      )}
    </div>
  )
}
