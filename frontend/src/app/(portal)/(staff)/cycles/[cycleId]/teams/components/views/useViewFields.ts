'use client'

import { useMemo } from 'react'
import { buildFieldCatalog } from '@/lib/candidate-views/fields'
import { useCandidateViewColumns } from '@/lib/queries/candidate-views'
import { useInterviewForm } from '@/lib/queries/interview-forms'
import { useQuestions } from '@/lib/queries/questions'

export function useViewFields(cycleId: string, roleId: string) {
  const { data: columns = [] } = useCandidateViewColumns(cycleId, roleId)
  const { data: form } = useInterviewForm(cycleId, roleId)
  const { data: questions = [] } = useQuestions(cycleId, roleId)
  return useMemo(
    () =>
      buildFieldCatalog({
        columns,
        interviewQuestions: form?.questions ?? [],
        questions,
      }),
    [columns, form, questions]
  )
}
