import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createInterviewScript,
  deleteInterviewScript,
  getInterviewScript,
  getInterviewScriptById,
  listInterviewScripts,
  setInterviewScript,
  updateInterviewScript,
  updateInterviewScriptById,
} from '@/generated/interview-script/interview-script'
import type { RequestOptions } from '@/lib/api/orval-mutator'
import type {
  InterviewScript,
  InterviewScriptChallengeTrack,
} from '@/lib/api/types'
import { queryKeys } from './keys'

type RawTrack = Partial<InterviewScriptChallengeTrack> | null | undefined

function normalizeTrack(t: RawTrack): InterviewScriptChallengeTrack {
  return { label: t?.label ?? '', followUps: t?.followUps ?? [] }
}

function normalizeTracks(raw: unknown): InterviewScriptChallengeTrack[] {
  const list: RawTrack[] = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object'
      ? Object.values(raw)
      : []
  return list
    .map(normalizeTrack)
    .filter((t) => t.label || t.followUps.some(Boolean))
}

export function normalizeScript(s: InterviewScript): InterviewScript {
  return {
    ...s,
    questions: s.questions ?? [],
    post_interview_checklist: s.post_interview_checklist ?? [],
    challenge_tracks: normalizeTracks(s.challenge_tracks),
  }
}

export function useInterviewScript(
  cycleId: string,
  roleId: string,
  opts?: RequestOptions
) {
  return useQuery({
    queryKey: queryKeys.interviewScript.detail(cycleId, roleId),
    queryFn: async () =>
      normalizeScript(
        (await getInterviewScript(
          cycleId,
          { role_id: roleId },
          opts
        )) as InterviewScript
      ),
    enabled: !!cycleId && !!roleId,
  })
}

export function useUpdateInterviewScript() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: {
      cycleId: string
      roleId: string
      body: Parameters<typeof updateInterviewScript>[1]
      opts?: RequestOptions
    }) =>
      updateInterviewScript(
        vars.cycleId,
        vars.body,
        { role_id: vars.roleId },
        vars.opts
      ),
    onSuccess: (data, vars) => {
      queryClient.setQueryData(
        queryKeys.interviewScript.detail(vars.cycleId, vars.roleId),
        normalizeScript(data as InterviewScript)
      )
    },
  })
}

export type ScriptSummary = { id: string; name: string }

// The main script (no name) first, then the named ones chiefs assign per interview.
export function useInterviewScripts(cycleId: string, roleId: string) {
  return useQuery({
    queryKey: queryKeys.interviewScript.list(cycleId, roleId),
    queryFn: async () =>
      ((await listInterviewScripts(cycleId, { role_id: roleId })) ?? []).map(
        (s): ScriptSummary => ({ id: s.id, name: s.name })
      ),
    enabled: !!cycleId && !!roleId,
  })
}

export function useInterviewScriptById(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.interviewScript.byId(id ?? ''),
    queryFn: async () =>
      normalizeScript((await getInterviewScriptById(id!)) as InterviewScript),
    enabled: !!id,
  })
}

export function useInterviewScriptMutations(cycleId: string, roleId: string) {
  const queryClient = useQueryClient()
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.interviewScript.all })
  return {
    create: useMutation({
      mutationFn: (v: { name: string; copyFrom?: string }) =>
        createInterviewScript(
          cycleId,
          { name: v.name, copy_from: v.copyFrom },
          { role_id: roleId }
        ) as Promise<InterviewScript>,
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: (v: {
        id: string
        body: Parameters<typeof updateInterviewScriptById>[1]
      }) => updateInterviewScriptById(v.id, v.body) as Promise<InterviewScript>,
      onSuccess: (data, v) => {
        queryClient.setQueryData(
          queryKeys.interviewScript.byId(v.id),
          normalizeScript(data)
        )
        refresh()
      },
    }),
    remove: useMutation({
      mutationFn: (id: string) => deleteInterviewScript(id),
      onSuccess: () => {
        refresh()
        queryClient.invalidateQueries({
          queryKey: queryKeys.interviewBoard.all,
        })
      },
    }),
  }
}

export function useSetInterviewScript(cycleId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (v: {
      applicationId: string
      option?: string
      scriptId: string | null
    }) =>
      setInterviewScript(v.applicationId, {
        route_option: v.option || undefined,
        script_id: v.scriptId,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.interviewBoard.detail(cycleId),
      })
      queryClient.invalidateQueries({ queryKey: queryKeys.interviews.all })
    },
  })
}
