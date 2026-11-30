import type { AnswerValue } from '@/app/(portal)/applicant/applications/components/QuestionField'
import type {
  InterviewAnswer,
  InterviewForm,
  InterviewQuestion,
  InterviewSection,
} from '@/lib/api/types'

export type InterviewFormGroup = {
  section: InterviewSection | null
  questions: InterviewQuestion[]
}

const byOrder = <T extends { display_order: number; created_at: string }>(
  a: T,
  b: T
) =>
  a.display_order - b.display_order || a.created_at.localeCompare(b.created_at)

export function interviewFormGroups(
  form: InterviewForm | undefined
): InterviewFormGroup[] {
  const sections = [...(form?.sections ?? [])].sort(byOrder)
  const questions = [...(form?.questions ?? [])].sort(byOrder)
  const known = new Set(sections.map((s) => s.id))
  return [
    ...sections.map((section) => ({
      section,
      questions: questions.filter((q) => q.section_id === section.id),
    })),
    {
      section: null,
      questions: questions.filter(
        (q) => !q.section_id || !known.has(q.section_id)
      ),
    },
  ].filter((g) => g.questions.length > 0)
}

export function answerValues(answers: InterviewAnswer[] | undefined) {
  const map: Record<string, AnswerValue> = {}
  for (const a of answers ?? []) {
    if (a.score != null) map[a.question_id] = { text: String(a.score) }
    else if (a.answer_options?.length) {
      map[a.question_id] = { options: a.answer_options }
    } else map[a.question_id] = { text: a.answer_text ?? '' }
  }
  return map
}

export function answerSubmission(
  question: InterviewQuestion,
  value: AnswerValue | undefined
) {
  if (question.question_type === 'checkbox') {
    return { question_id: question.id, answer_options: value?.options ?? [] }
  }
  if (question.question_type === 'score') {
    return {
      question_id: question.id,
      score: value?.text ? Number(value.text) : undefined,
    }
  }
  return { question_id: question.id, answer_text: value?.text ?? '' }
}

export type GroupScore = { score: number; max: number; answered: number }

export function groupScore(
  questions: InterviewQuestion[],
  answers: InterviewAnswer[]
): GroupScore | null {
  const scored = questions.filter(
    (q) => q.question_type === 'score' && q.ranked && q.score_max != null
  )
  if (scored.length === 0) return null
  const byQuestion = new Map(answers.map((a) => [a.question_id, a]))
  let score = 0
  let answered = 0
  for (const q of scored) {
    const s = byQuestion.get(q.id)?.score
    if (s == null) continue
    score += s
    answered++
  }
  return {
    score,
    answered,
    max: scored.reduce((sum, q) => sum + (q.score_max ?? 0), 0),
  }
}
