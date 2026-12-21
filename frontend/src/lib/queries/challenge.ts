import { useQuery } from '@tanstack/react-query'
import { getChallengeResult } from '@/generated/applicants/applicants'
import type { ChallengeResult } from '@/lib/api/types'
import { queryKeys } from './keys'

// null means the challenge server lookup isn't configured.
export function useChallengeResult(nuid: string) {
  return useQuery({
    queryKey: queryKeys.challenge.detail(nuid),
    queryFn: async () =>
      ((await getChallengeResult(nuid)) as ChallengeResult | null) ?? null,
    enabled: !!nuid,
    retry: 1,
    staleTime: 60_000,
  })
}
