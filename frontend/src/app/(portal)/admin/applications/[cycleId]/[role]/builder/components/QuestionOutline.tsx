'use client'

import type { QuestionType } from '@/lib/api/types'
import { QUESTION_TYPE_META } from './constants'
import { SectionLabel } from '@/components/ui/section-label'

// Minimal shape — satisfied by both Question and ReviewQuestion, so this one
// component works for both the application and review-question builders.
type OutlineQuestion = {
  id: string
  question_text: string
  question_type: QuestionType
  page_title?: string
}

export function QuestionOutline({
  questions,
}: {
  questions: OutlineQuestion[]
}) {
  function handleSelect(id: string) {
    document
      .getElementById(`question-${id}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  return (
    <div>
      <SectionLabel as="p" className="mb-2 px-3">
        Questions
      </SectionLabel>
      {questions.length === 0 ? (
        <p className="text-text-faint px-3 text-sm">No questions yet.</p>
      ) : (
        <div className="flex flex-col gap-0.5">
          {questions.map((question, index) => {
            const Icon = QUESTION_TYPE_META[question.question_type].icon
            return (
              <div key={question.id} className="flex flex-col">
                {question.page_title && (
                  <p className="text-text-default mt-3 mb-1 px-3 text-xs font-semibold first:mt-0">
                    {question.page_title}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => handleSelect(question.id)}
                  className="text-text-secondary hover:text-text-default flex items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-gray-100"
                >
                  <span className="text-text-faint w-4 shrink-0 text-xs font-medium">
                    {index + 1}
                  </span>
                  <Icon className="text-text-subtle h-4 w-4 shrink-0" />
                  <span className="truncate">
                    {question.question_text || 'Untitled question'}
                  </span>
                </button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
