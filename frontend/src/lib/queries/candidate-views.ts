import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createCandidateView,
  deleteCandidateView,
  listCandidateViewColumns,
  listCandidateViews,
  updateCandidateView,
} from '@/generated/candidate-views/candidate-views'
import type { View } from '@/generated/model'
import type { RequestOptions } from '@/lib/api/orval-mutator'
import {
  parseViewConfig,
  toSavedConfig,
  type ViewConfig,
} from '@/lib/candidate-views/config'
import { queryKeys } from './keys'

export type CandidateView = Omit<View, '$schema' | 'config'> & {
  config: ViewConfig
}

function withConfig(v: View): CandidateView {
  return { ...v, config: parseViewConfig(v.config) }
}

export function useCandidateViews(
  cycleId: string,
  roleId: string,
  opts?: RequestOptions
) {
  return useQuery({
    queryKey: queryKeys.candidateViews.list(cycleId, roleId),
    queryFn: async () =>
      (
        (await listCandidateViews(cycleId, { role_id: roleId }, opts)) ?? []
      ).map((v) => withConfig(v as View)),
    enabled: !!cycleId && !!roleId,
  })
}

export function useCandidateViewColumns(cycleId: string, roleId: string) {
  return useQuery({
    queryKey: queryKeys.candidateViews.columns(cycleId, roleId),
    queryFn: async () =>
      (await listCandidateViewColumns(cycleId, { role_id: roleId })) ?? [],
    enabled: !!cycleId && !!roleId,
  })
}

function useInvalidateViews() {
  const queryClient = useQueryClient()
  return (cycleId: string, roleId: string) =>
    queryClient.invalidateQueries({
      queryKey: queryKeys.candidateViews.list(cycleId, roleId),
    })
}

export function useCreateCandidateView() {
  const invalidate = useInvalidateViews()
  return useMutation({
    mutationFn: async (vars: {
      cycleId: string
      roleId: string
      name: string
      config: ViewConfig
      displayOrder?: number
    }) =>
      withConfig(
        (await createCandidateView(vars.cycleId, {
          role_id: vars.roleId,
          name: vars.name,
          config: toSavedConfig(vars.config),
          display_order: vars.displayOrder,
        })) as View
      ),
    onSuccess: (_v, vars) => invalidate(vars.cycleId, vars.roleId),
  })
}

export function useUpdateCandidateView() {
  const invalidate = useInvalidateViews()
  return useMutation({
    mutationFn: async (vars: {
      view: CandidateView
      name?: string
      config?: ViewConfig
      displayOrder?: number
    }) =>
      withConfig(
        (await updateCandidateView(vars.view.id, {
          name: vars.name,
          config: vars.config && toSavedConfig(vars.config),
          display_order: vars.displayOrder,
        })) as View
      ),
    onSuccess: (_v, vars) => invalidate(vars.view.cycle_id, vars.view.role_id),
  })
}

export function useDeleteCandidateView() {
  const invalidate = useInvalidateViews()
  return useMutation({
    mutationFn: (view: CandidateView) => deleteCandidateView(view.id),
    onSuccess: (_v, view) => invalidate(view.cycle_id, view.role_id),
  })
}
