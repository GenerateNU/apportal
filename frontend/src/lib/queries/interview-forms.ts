import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createInterviewQuestion,
  createInterviewSection,
  deleteInterviewQuestion,
  deleteInterviewSection,
  getInterviewForm,
  updateInterviewQuestion,
  updateInterviewSection,
} from '@/generated/interview-forms/interview-forms'
import type { RequestOptions } from '@/lib/api/orval-mutator'
import type {
  InterviewForm,
  InterviewQuestion,
  InterviewSection,
} from '@/lib/api/types'
import { queryKeys } from './keys'

export async function fetchInterviewForm(
  cycleId: string,
  roleId?: string,
  opts?: RequestOptions
): Promise<InterviewForm> {
  const form = await getInterviewForm(cycleId, { role_id: roleId }, opts)
  return {
    sections: (form?.sections ?? []) as InterviewSection[],
    questions: (form?.questions ?? []) as InterviewQuestion[],
  }
}

export function useInterviewForm(
  cycleId: string,
  roleId?: string,
  opts?: RequestOptions
) {
  return useQuery({
    queryKey: queryKeys.interviewForms.detail(cycleId, roleId),
    queryFn: () => fetchInterviewForm(cycleId, roleId, opts),
    enabled: !!cycleId,
  })
}

function useInvalidateForms() {
  const queryClient = useQueryClient()
  return () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.interviewForms.all })
}

export function useCreateInterviewSection() {
  const invalidate = useInvalidateForms()
  return useMutation({
    mutationFn: (vars: {
      cycleId: string
      body: Parameters<typeof createInterviewSection>[1]
      opts?: RequestOptions
    }) => createInterviewSection(vars.cycleId, vars.body, vars.opts),
    onSuccess: invalidate,
  })
}

export function useUpdateInterviewSection() {
  const invalidate = useInvalidateForms()
  return useMutation({
    mutationFn: (vars: {
      id: string
      body: Parameters<typeof updateInterviewSection>[1]
      opts?: RequestOptions
    }) => updateInterviewSection(vars.id, vars.body, vars.opts),
    onSuccess: invalidate,
  })
}

export function useDeleteInterviewSection() {
  const invalidate = useInvalidateForms()
  return useMutation({
    mutationFn: (vars: {
      id: string
      deleteQuestions: boolean
      opts?: RequestOptions
    }) =>
      deleteInterviewSection(
        vars.id,
        { delete_questions: vars.deleteQuestions },
        vars.opts
      ),
    onSuccess: invalidate,
  })
}

export function useCreateInterviewQuestion() {
  const invalidate = useInvalidateForms()
  return useMutation({
    mutationFn: (vars: {
      cycleId: string
      body: Parameters<typeof createInterviewQuestion>[1]
      opts?: RequestOptions
    }) => createInterviewQuestion(vars.cycleId, vars.body, vars.opts),
    onSuccess: invalidate,
  })
}

export function useUpdateInterviewQuestion() {
  const invalidate = useInvalidateForms()
  return useMutation({
    mutationFn: (vars: {
      id: string
      body: Parameters<typeof updateInterviewQuestion>[1]
      opts?: RequestOptions
    }) => updateInterviewQuestion(vars.id, vars.body, vars.opts),
    onSuccess: invalidate,
  })
}

export function useDeleteInterviewQuestion() {
  const invalidate = useInvalidateForms()
  return useMutation({
    mutationFn: (vars: { id: string; opts?: RequestOptions }) =>
      deleteInterviewQuestion(vars.id, vars.opts),
    onSuccess: invalidate,
  })
}

type Ordered = { id: string; display_order: number }

function reorder<T extends Ordered>(
  ordered: T[],
  update: (id: string, index: number) => Promise<unknown>
) {
  return Promise.all(
    ordered.map((row, index) =>
      row.display_order === index ? null : update(row.id, index)
    )
  )
}

export function useReorderInterviewForm(cycleId: string, roleId: string) {
  const queryClient = useQueryClient()
  const key = queryKeys.interviewForms.detail(cycleId, roleId)
  return useMutation({
    mutationFn: async (vars: {
      sections?: InterviewSection[]
      questions?: InterviewQuestion[]
      opts?: RequestOptions
    }) => {
      await Promise.all([
        reorder(vars.sections ?? [], (id, display_order) =>
          updateInterviewSection(id, { display_order }, vars.opts)
        ),
        reorder(vars.questions ?? [], (id, display_order) =>
          updateInterviewQuestion(id, { display_order }, vars.opts)
        ),
      ])
    },
    onMutate: async (vars) => {
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<InterviewForm>(key)
      if (previous) {
        const at = (rows: Ordered[] | undefined) =>
          new Map(rows?.map((r, i) => [r.id, i]))
        const sectionAt = at(vars.sections)
        const questionAt = at(vars.questions)
        queryClient.setQueryData<InterviewForm>(key, {
          sections: previous.sections.map((s) => ({
            ...s,
            display_order: sectionAt.get(s.id) ?? s.display_order,
          })),
          questions: previous.questions.map((q) => ({
            ...q,
            display_order: questionAt.get(q.id) ?? q.display_order,
          })),
        })
      }
      return { previous }
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  })
}
