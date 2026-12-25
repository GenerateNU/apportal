import { useState } from 'react'
import { Pencil } from 'lucide-react'
import type { Question, WrittenAnswer } from '@/lib/api/types'
import { AnswerCell } from './AnswerCell'
import { AnswerEditor } from './AnswerEditor'

export function ResponseField({
  question,
  answer,
  applicable,
  loading,
  editable,
}: {
  question: Question
  answer: WrittenAnswer | undefined
  applicable: boolean
  loading?: boolean
  editable?: { applicationId: string; index: number }
}) {
  const [editing, setEditing] = useState(false)

  if (editable && editing) {
    return (
      <div className="border-b border-gray-100 py-5 first:pt-0 last:border-b-0">
        <AnswerEditor
          question={question}
          answer={answer}
          applicationId={editable.applicationId}
          index={editable.index}
          onDone={() => setEditing(false)}
        />
      </div>
    )
  }

  return (
    <div className="flex scroll-mt-6 flex-col gap-2 border-b border-gray-100 py-5 first:pt-0 last:border-b-0">
      <div className="flex items-start gap-1.5">
        <p className="font-display text-text-subtle text-[11px] font-bold tracking-wider uppercase">
          {question.question_text}
        </p>
        {editable && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            aria-label={`Edit answer to ${question.question_text}`}
            title="Edit answer"
            className="text-text-subtle hover:text-ink shrink-0 transition-colors"
          >
            <Pencil size={12} />
          </button>
        )}
      </div>
      <div className="text-ink text-base leading-relaxed">
        <AnswerCell
          answer={answer}
          applicable={applicable}
          questionType={question.question_type}
          truncate={false}
          loading={loading}
        />
      </div>
    </div>
  )
}
