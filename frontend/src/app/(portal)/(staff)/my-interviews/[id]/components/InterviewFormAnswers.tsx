'use client'

import { SectionLabel } from '@/components/ui/section-label'
import type { InterviewAnswer, InterviewQuestion } from '@/lib/api/types'
import { groupScore, interviewFormGroups } from '@/lib/interview-form'
import { useInterviewForm } from '@/lib/queries/interview-forms'

function answerText(question: InterviewQuestion, answer?: InterviewAnswer) {
  if (!answer) return null
  if (question.question_type === 'score' && answer.score != null) {
    return `${answer.score} / ${question.score_max}`
  }
  if (answer.answer_options?.length) return answer.answer_options.join(', ')
  return answer.answer_text || null
}

export function InterviewFormAnswers({
  cycleId,
  role,
  answers,
  heading = true,
}: {
  cycleId: string
  role: string
  answers: InterviewAnswer[]
  heading?: boolean
}) {
  const { data: form } = useInterviewForm(cycleId, role)
  const groups = interviewFormGroups(form)
  if (groups.length === 0) return null
  const byQuestion = new Map(answers.map((a) => [a.question_id, a]))

  return (
    <div className="flex flex-col gap-5">
      {heading && <SectionLabel as="h3">Interview form</SectionLabel>}
      {groups.map((group) => {
        const total = groupScore(group.questions, answers)
        return (
          <div key={group.section?.id ?? 'none'} className="flex flex-col">
            <div className="flex items-baseline justify-between gap-3 border-b border-gray-200 pb-1.5">
              <span className="text-ink text-sm font-semibold">
                {group.section?.name ?? 'Other questions'}
              </span>
              {total && (
                <span className="text-text-muted text-sm tabular-nums">
                  {total.answered === 0
                    ? 'Not scored'
                    : `${total.score} / ${total.max}`}
                </span>
              )}
            </div>
            <dl>
              {group.questions.map((q) => {
                const text = answerText(q, byQuestion.get(q.id))
                return (
                  <div
                    key={q.id}
                    className="grid grid-cols-1 gap-1 border-b border-gray-100 py-2 sm:grid-cols-[minmax(0,14rem)_1fr] sm:gap-4"
                  >
                    <dt className="text-text-muted text-sm">
                      {q.question_text}
                    </dt>
                    <dd className="text-text-default min-w-0 text-sm wrap-anywhere whitespace-pre-wrap">
                      {text ?? (
                        <span className="text-text-faint">Not answered.</span>
                      )}
                    </dd>
                  </div>
                )
              })}
            </dl>
          </div>
        )
      })}
    </div>
  )
}
