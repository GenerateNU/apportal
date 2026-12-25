import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { apiErrorDetail } from '@/lib/api/client'
import type { Question, WrittenAnswer } from '@/lib/api/types'
import { useEditAnswerAsAdmin } from '@/lib/queries/answers'
import { takesFile, takesLink } from '@/lib/question-types'
import {
  QuestionField,
  type AnswerValue,
} from '@/app/(portal)/applicant/applications/components/QuestionField'
import { answerError } from '@/app/(portal)/applicant/applications/lib/validation'
import { normalizeUrl } from '@/app/(portal)/applicant/applications/lib/url'

function toValue(question: Question, answer?: WrittenAnswer): AnswerValue {
  if (!answer) return {}
  if (answer.answer_file_path) {
    return {
      filePath: answer.answer_file_path,
      fileName: answer.answer_file_name ?? undefined,
    }
  }
  if (question.question_type === 'checkbox') {
    return { options: answer.answer_options ?? [] }
  }
  if (answer.answer_options?.length) return { text: answer.answer_options[0] }
  return { text: answer.answer_text ?? '' }
}

function toBody(question: Question, value: AnswerValue) {
  if (question.question_type === 'checkbox') {
    return { answer_options: value.options ?? [] }
  }
  if (takesFile(question.question_type) && value.filePath) {
    return {
      answer_file_path: value.filePath,
      answer_file_name: value.fileName ?? '',
    }
  }
  return { answer_text: value.text ?? '' }
}

export function AnswerEditor({
  question,
  answer,
  applicationId,
  index,
  onDone,
}: {
  question: Question
  answer: WrittenAnswer | undefined
  applicationId: string
  index: number
  onDone: () => void
}) {
  const [value, setValue] = useState(() => toValue(question, answer))
  const [error, setError] = useState<string>()
  const edit = useEditAnswerAsAdmin()

  async function save() {
    const next =
      takesLink(question.question_type) && value.text
        ? { ...value, text: normalizeUrl(value.text) }
        : value
    const invalid = answerError(question, next)
    if (invalid) {
      setError(invalid)
      return
    }
    try {
      await edit.mutateAsync({
        applicationId,
        questionId: question.id,
        body: toBody(question, next),
      })
      onDone()
    } catch (err) {
      setError(apiErrorDetail(err) || "Couldn't save the answer.")
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <QuestionField
        question={question}
        index={index}
        value={value}
        onChange={(next) => {
          setValue(next)
          setError(undefined)
        }}
        error={error}
        disabled={edit.isPending}
        applicationId={applicationId}
      />
      <div className="flex justify-end gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={onDone}
          disabled={edit.isPending}
        >
          Cancel
        </Button>
        <Button size="sm" onClick={save} disabled={edit.isPending}>
          {edit.isPending ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </div>
  )
}
