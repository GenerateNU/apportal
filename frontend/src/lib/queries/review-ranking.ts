import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  advanceShortlist,
  deleteReviewCutoff,
  deleteReviewCutoffOverride,
  deleteReviewCutoffOverrides,
  getReviewRanking,
  putReviewCutoff,
  putReviewCutoffOverride,
  setInterviewRoute,
  skipReview,
} from '@/generated/review-ranking/review-ranking'
import type { PutCutoffInputBodyMode } from '@/generated/model/putCutoffInputBodyMode'
import type { ReviewRanking } from '@/generated/model/reviewRanking'
import { queryKeys } from './keys'

export type CutoffMode = PutCutoffInputBodyMode

export function useReviewRanking(cycleId: string, roleId: string) {
  return useQuery({
    queryKey: queryKeys.reviewRanking.detail(cycleId, roleId),
    queryFn: () =>
      getReviewRanking(cycleId, { role_id: roleId }) as Promise<ReviewRanking>,
    enabled: !!cycleId && !!roleId,
  })
}

function useInvalidateRanking(cycleId: string, roleId: string) {
  const queryClient = useQueryClient()
  return () =>
    queryClient.invalidateQueries({
      queryKey: queryKeys.reviewRanking.detail(cycleId, roleId),
    })
}

export function useSetCutoff(cycleId: string, roleId: string) {
  const invalidate = useInvalidateRanking(cycleId, roleId)
  return useMutation({
    mutationFn: async ({
      option = '',
      cutoff,
    }: {
      option?: string
      cutoff: { mode: CutoffMode; value: number } | null
    }) => {
      const params = { role_id: roleId, ...(option ? { option } : {}) }
      if (cutoff) await putReviewCutoff(cycleId, cutoff, params)
      else await deleteReviewCutoff(cycleId, params)
    },
    onSuccess: invalidate,
  })
}

export function useClearOverrides(cycleId: string, roleId: string) {
  const invalidate = useInvalidateRanking(cycleId, roleId)
  return useMutation({
    mutationFn: () => deleteReviewCutoffOverrides(cycleId, { role_id: roleId }),
    onSuccess: invalidate,
  })
}

export function useSetCutoffOverride(cycleId: string, roleId: string) {
  const invalidate = useInvalidateRanking(cycleId, roleId)
  return useMutation({
    mutationFn: async (vars: {
      applicationId: string
      included: boolean | null
    }) => {
      if (vars.included === null)
        await deleteReviewCutoffOverride(vars.applicationId)
      else
        await putReviewCutoffOverride(vars.applicationId, {
          included: vars.included,
        })
    },
    onSuccess: invalidate,
  })
}

export function useAdvanceShortlist(cycleId: string, roleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: {
      applicationIds: string[]
      interviewOptions?: Record<string, string[]>
      keepRest?: boolean
    }) =>
      advanceShortlist(
        cycleId,
        {
          application_ids: vars.applicationIds,
          interview_options: vars.interviewOptions,
          keep_rest: vars.keepRest,
        },
        { role_id: roleId }
      ),
    onSuccess: () => {
      for (const key of [
        queryKeys.applications.all,
        queryKeys.reviewRanking.all,
        queryKeys.workflow.all,
      ])
        queryClient.invalidateQueries({ queryKey: key })
    },
  })
}

export function useSkipReview(cycleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (applicationIds: string[]) =>
      skipReview(cycleId, { application_ids: applicationIds }),
    onSuccess: () => {
      for (const key of [
        queryKeys.applications.all,
        queryKeys.reviewRanking.all,
        queryKeys.workflow.all,
      ])
        queryClient.invalidateQueries({ queryKey: key })
    },
  })
}

export function useSetInterviewRoute() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: { applicationId: string; options: string[] }) =>
      setInterviewRoute(vars.applicationId, { options: vars.options }),
    onSuccess: () => {
      for (const key of [
        queryKeys.staffing.all,
        queryKeys.reviewRanking.all,
        queryKeys.interviewBoard.all,
        queryKeys.interviews.all,
      ])
        queryClient.invalidateQueries({ queryKey: key })
    },
  })
}
