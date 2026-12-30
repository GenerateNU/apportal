import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  listDecisionTemplates,
  listDecisions,
  markDecisionsSent,
  rejectApplication,
  rejectApplications,
  unrejectApplication,
  updateDecisionTemplate,
  upsertDecision,
  setApplicationStage,
} from '@/generated/decisions/decisions'
import type { RequestOptions } from '@/lib/api/orval-mutator'
import type {
  ApplicationStage,
  DecisionKind,
  DecisionRow,
  DecisionTemplate,
} from '@/lib/api/types'
import { queryKeys } from './keys'

export interface DecisionListParams {
  role_id?: string
  kind?: DecisionKind
  // A lead's own queue: only applicants they interviewed.
  interviewer_nuid?: string
  search?: string
}

// Every row the page renders in one request — the list carries the applicant,
// the letter that applies, and whatever's been written, so no row needs a
// follow-up fetch.
export function useDecisions(
  cycleId: string,
  params?: DecisionListParams,
  opts?: RequestOptions
) {
  return useQuery({
    queryKey: queryKeys.decisions.list(cycleId, params),
    queryFn: async () =>
      ((await listDecisions(cycleId, params, opts))?.rows ??
        []) as DecisionRow[],
    enabled: !!cycleId,
  })
}

// Both letters for a (cycle, role). The backend seeds default content on first
// access, so this never returns an empty pair for a real cycle.
export function useDecisionTemplates(
  cycleId: string,
  roleId: string,
  opts?: RequestOptions
) {
  return useQuery({
    queryKey: queryKeys.decisions.templates(cycleId, roleId),
    queryFn: async () =>
      ((await listDecisionTemplates(cycleId, { role_id: roleId }, opts)) ??
        []) as DecisionTemplate[],
    enabled: !!cycleId && !!roleId,
  })
}

export interface UpsertDecisionVars {
  applicationId: string
  feedback?: string
  compliments?: string
  // Chief-only; the backend rejects these from anyone else.
  kind?: DecisionKind
  body_override?: string
  mark_sent?: boolean
}

// Writes one applicant's paragraphs. The response is the whole recomputed row
// (status included), so it's patched straight into every cached list rather
// than triggering a refetch of the entire cycle.
export function useUpsertDecision(cycleId: string, opts?: RequestOptions) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ applicationId, ...body }: UpsertDecisionVars) =>
      (await upsertDecision(applicationId, body, opts)) as DecisionRow,
    onSuccess: (row, vars) => {
      queryClient.setQueriesData<DecisionRow[]>(
        { queryKey: queryKeys.decisions.lists() },
        (rows) =>
          rows?.map((r) =>
            r.application_id === row.application_id ? row : r
          ) ?? rows
      )
      // Only a kind change moves a row between lists, which patching in place
      // can't express. Every other edit is already correct above, and this
      // fires on each save — refetching the cycle every time would be waste.
      if (vars.kind) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.decisions.listsForCycle(cycleId),
        })
      }
    },
  })
}

export function useUpdateDecisionTemplate(
  cycleId: string,
  roleId: string,
  opts?: RequestOptions
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (vars: {
      kind: DecisionKind
      subject: string
      body: string
    }) =>
      (await updateDecisionTemplate(
        cycleId,
        { subject: vars.subject, body: vars.body },
        { role_id: roleId, kind: vars.kind },
        opts
      )) as DecisionTemplate,
    onSuccess: (template) => {
      queryClient.setQueryData<DecisionTemplate[]>(
        queryKeys.decisions.templates(cycleId, roleId),
        (templates) =>
          templates?.map((t) => (t.kind === template.kind ? template : t)) ??
          templates
      )
    },
  })
}

export function useMarkGenericSent(cycleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (applicationIds: string[]) =>
      markDecisionsSent(cycleId, { application_ids: applicationIds }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.decisions.listsForCycle(cycleId),
      })
      void queryClient.invalidateQueries({
        queryKey: queryKeys.applications.all,
      })
    },
  })
}

// Reject drops unfinished assignments, so every board that lists them is stale too.
export function useRejectApplication(cycleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: { applicationId: string; undo?: boolean }) =>
      vars.undo
        ? unrejectApplication(vars.applicationId)
        : rejectApplication(vars.applicationId),
    onSuccess: () => {
      for (const key of [
        queryKeys.applications.all,
        queryKeys.decisions.listsForCycle(cycleId),
        queryKeys.leadAssignments.all,
        queryKeys.interviews.all,
        queryKeys.interviewBoard.all,
        queryKeys.reviewBoard.all,
        queryKeys.interviewReviewAssignments.all,
        queryKeys.reviewRanking.all,
        queryKeys.workflow.all,
      ])
        void queryClient.invalidateQueries({ queryKey: key })
    },
  })
}

export function useSetApplicationStage(cycleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: { applicationId: string; stage: ApplicationStage }) =>
      setApplicationStage(vars.applicationId, { stage: vars.stage }),
    onSuccess: () => {
      for (const key of [
        queryKeys.applications.all,
        queryKeys.decisions.listsForCycle(cycleId),
        queryKeys.leadAssignments.all,
        queryKeys.interviews.all,
        queryKeys.interviewBoard.all,
        queryKeys.reviewBoard.all,
        queryKeys.interviewReviewAssignments.all,
        queryKeys.reviewRanking.all,
        queryKeys.workflow.all,
      ])
        void queryClient.invalidateQueries({ queryKey: key })
    },
  })
}

export function useRejectApplications(cycleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (applicationIds: string[]) =>
      rejectApplications({ application_ids: applicationIds }),
    onSuccess: () => {
      for (const key of [
        queryKeys.applications.all,
        queryKeys.decisions.listsForCycle(cycleId),
        queryKeys.leadAssignments.all,
        queryKeys.interviews.all,
        queryKeys.interviewBoard.all,
        queryKeys.reviewBoard.all,
        queryKeys.interviewReviewAssignments.all,
        queryKeys.reviewRanking.all,
        queryKeys.workflow.all,
      ])
        void queryClient.invalidateQueries({ queryKey: key })
    },
  })
}
