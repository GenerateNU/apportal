import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  listReviewGates,
  setReviewRelease,
} from '@/generated/workflow/workflow'
import type { ReviewGate } from '@/generated/model'
import { queryKeys } from './keys'

export type ReviewKind = 'written' | 'recording'

export function useReviewGates(cycleId: string) {
  return useQuery({
    queryKey: queryKeys.reviewGates.list(cycleId),
    queryFn: async () =>
      ((await listReviewGates(cycleId)) ?? []) as ReviewGate[],
    enabled: !!cycleId,
  })
}

export function useSetReviewRelease(cycleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (v: { roleId: string; kind: ReviewKind; released: boolean }) =>
      setReviewRelease(cycleId, {
        role_id: v.roleId,
        kind: v.kind,
        released: v.released,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.reviewGates.all })
      queryClient.invalidateQueries({ queryKey: queryKeys.writtenReviews.all })
      queryClient.invalidateQueries({
        queryKey: queryKeys.recordingReviews.all,
      })
    },
  })
}
