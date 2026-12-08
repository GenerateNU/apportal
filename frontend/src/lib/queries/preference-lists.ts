import { useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  addPreferenceListMember,
  createPreferenceList,
  createPreferenceListComment,
  deletePreferenceList,
  deletePreferenceListEntry,
  deletePreferenceListPersonalEntry,
  getPreferenceList,
  listPreferenceListDetails,
  listPreferenceLists,
  removePreferenceListMember,
  reorderPreferenceListEntries,
  reorderPreferenceListPersonalEntries,
  updatePreferenceList,
  updatePreferenceListComment,
  upsertPreferenceListEntry,
  upsertPreferenceListPersonalEntry,
} from '@/generated/preference-lists/preference-lists'
import {
  clearOpeningDeadline,
  setOpeningDeadline,
} from '@/generated/workflow/workflow'
import type { WorkflowChange } from '@/generated/model'
import type { RequestOptions } from '@/lib/api/orval-mutator'
import { useWorkflow } from './workflow'
import type {
  PreferenceListComment,
  PreferenceListDetail,
  PreferenceListEntry,
  PreferenceListEntryDetail,
  PreferenceListMember,
  PreferenceListPersonalEntry,
  PreferenceListPersonalEntryDetail,
  PreferenceListSummary,
  PreferenceListStatus,
} from '@/lib/api/types'
import { useCurrentUser } from './users'
import { useStaffAccess } from './cycle-staff'
import { managesCycle, otherTeamsHidden } from '@/lib/blind-review'
import { queryKeys } from './keys'

const PREFERENCE_LIST_POLL_MS = 8000

export async function fetchPreferenceLists(
  cycleId: string,
  opts?: RequestOptions
) {
  const lists = ((await listPreferenceLists(cycleId, opts)) ??
    []) as PreferenceListSummary[]
  return lists.map((list) => ({
    ...list,
    member_names: list.member_names ?? [],
  }))
}

export function usePreferenceLists(cycleId: string, opts?: RequestOptions) {
  return useQuery({
    queryKey: queryKeys.preferenceLists.list(cycleId),
    queryFn: () => fetchPreferenceLists(cycleId, opts),
    enabled: !!cycleId,
  })
}

export function usePreferenceList(
  id: string,
  { poll = false }: { poll?: boolean } = {},
  opts?: RequestOptions
) {
  return useQuery({
    queryKey: queryKeys.preferenceLists.detail(id),
    queryFn: () => getPreferenceList(id, opts) as Promise<PreferenceListDetail>,
    enabled: !!id,
    refetchInterval: poll ? PREFERENCE_LIST_POLL_MS : false,
  })
}

// Every group's full detail for a cycle in one request — the "all groups side
// by side" board. A lead gets only their own groups until one is submitted.
export function usePreferenceListDetails(
  cycleId: string,
  opts?: RequestOptions,
  { poll = false }: { poll?: boolean } = {}
) {
  return useQuery({
    queryKey: queryKeys.preferenceLists.allDetails(cycleId),
    queryFn: async () =>
      ((await listPreferenceListDetails(cycleId, opts)) ??
        []) as PreferenceListDetail[],
    enabled: !!cycleId,
    refetchInterval: poll ? PREFERENCE_LIST_POLL_MS : false,
  })
}

// False until both queries load, so the notice doesn't flash for chiefs.
export function useOtherTeamsHidden(cycleId: string) {
  const access = useStaffAccess()
  const { data: myLists } = usePreferenceLists(cycleId)
  if (access.isLoading || !myLists) return false
  return otherTeamsHidden(myLists, managesCycle(access, cycleId))
}

function invalidateSharedEntries(
  queryClient: ReturnType<typeof useQueryClient>,
  listId: string
) {
  const cycleId = queryClient.getQueryData<PreferenceListDetail>(
    queryKeys.preferenceLists.detail(listId)
  )?.cycle_id
  queryClient.invalidateQueries({
    queryKey: queryKeys.preferenceLists.detail(listId),
  })
  if (!cycleId) return
  queryClient.invalidateQueries({
    queryKey: queryKeys.preferenceLists.allDetails(cycleId),
  })
  queryClient.invalidateQueries({
    queryKey: queryKeys.preferenceLists.list(cycleId),
  })
}

export function useCreatePreferenceList() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: {
      cycleId: string
      name: string
      opts?: RequestOptions
    }) => createPreferenceList(vars.cycleId, { name: vars.name }, vars.opts),
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.preferenceLists.list(vars.cycleId),
      })
    },
  })
}

export function useUpdatePreferenceList() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: {
      id: string
      cycleId: string
      body: { name?: string; status?: PreferenceListStatus }
      opts?: RequestOptions
    }) => updatePreferenceList(vars.id, vars.body, vars.opts),
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.preferenceLists.detail(vars.id),
      })
      queryClient.invalidateQueries({
        queryKey: queryKeys.preferenceLists.list(vars.cycleId),
      })
      // Submitting is what shows a lead the other teams.
      queryClient.invalidateQueries({
        queryKey: queryKeys.preferenceLists.allDetails(vars.cycleId),
      })
    },
  })
}

export function useDeletePreferenceList() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: {
      id: string
      cycleId: string
      opts?: RequestOptions
    }) => deletePreferenceList(vars.id, vars.opts),
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.preferenceLists.list(vars.cycleId),
      })
    },
  })
}

function invalidateMembers(
  queryClient: ReturnType<typeof useQueryClient>,
  vars: { listId: string; cycleId?: string }
) {
  queryClient.invalidateQueries({
    queryKey: queryKeys.preferenceLists.detail(vars.listId),
  })
  if (!vars.cycleId) return
  queryClient.invalidateQueries({
    queryKey: queryKeys.preferenceLists.allDetails(vars.cycleId),
  })
  queryClient.invalidateQueries({
    queryKey: queryKeys.preferenceLists.list(vars.cycleId),
  })
}

export function useAddPreferenceListMember() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: {
      listId: string
      leadNuid: string
      cycleId?: string
      opts?: RequestOptions
    }) =>
      addPreferenceListMember(
        vars.listId,
        { lead_nuid: vars.leadNuid },
        vars.opts
      ) as Promise<PreferenceListMember>,
    onSuccess: (_data, vars) => invalidateMembers(queryClient, vars),
  })
}

export function useRemovePreferenceListMember() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: {
      listId: string
      memberId: string
      cycleId?: string
      opts?: RequestOptions
    }) => removePreferenceListMember(vars.listId, vars.memberId, vars.opts),
    onSuccess: (_data, vars) => invalidateMembers(queryClient, vars),
  })
}

export function useUpsertPreferenceListEntry() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: {
      listId: string
      applicationId: string
      reasoning?: string
      opts?: RequestOptions
    }) =>
      upsertPreferenceListEntry(
        vars.listId,
        vars.applicationId,
        { reasoning: vars.reasoning },
        vars.opts
      ) as Promise<PreferenceListEntry>,
    onSuccess: (_data, vars) => {
      invalidateSharedEntries(queryClient, vars.listId)
    },
  })
}

export function useDeletePreferenceListEntry() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: {
      listId: string
      applicationId: string
      opts?: RequestOptions
    }) => deletePreferenceListEntry(vars.listId, vars.applicationId, vars.opts),
    onSuccess: (_data, vars) => {
      invalidateSharedEntries(queryClient, vars.listId)
    },
  })
}

// A reorder request carries one role's slice of ids, not the whole list, so
// the optimistic update refills exactly the positions (and ranks) that slice
// already held — every other role's entries keep theirs. `inScope` narrows
// further for personal lists, where the same application_id can appear under
// several owners and only the caller's own entries are being reordered.
function applyReorder<T extends { application_id: string; rank: number }>(
  entries: T[],
  applicationIds: string[],
  inScope: (entry: T) => boolean = () => true
): T[] {
  const requested = new Set(applicationIds)
  const isMoving = (entry: T) =>
    requested.has(entry.application_id) && inScope(entry)

  const slots = entries.filter(isMoving)
  const byId = new Map(slots.map((e) => [e.application_id, e]))
  const moved = applicationIds
    .map((id) => byId.get(id))
    .filter((e): e is T => !!e)
  // A slice that doesn't line up with what's cached (a stale list, a
  // concurrent edit) is left alone — onSettled refetches either way.
  if (moved.length === 0 || moved.length !== slots.length) return entries

  const ranks = slots.map((e) => e.rank)
  let i = 0
  return entries.map((entry) => {
    if (!isMoving(entry)) return entry
    const next = { ...moved[i], rank: ranks[i] }
    i += 1
    return next
  })
}

export function useReorderPreferenceListEntries() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: {
      listId: string
      applicationIds: string[]
      opts?: RequestOptions
    }) =>
      reorderPreferenceListEntries(
        vars.listId,
        { application_ids: vars.applicationIds },
        vars.opts
      ) as Promise<PreferenceListEntryDetail[]>,
    // Dragging a row that snaps back for a round trip reads as a failed
    // drag, so the new order is written to the cache immediately and rolled
    // back only if the request actually fails.
    onMutate: async (vars) => {
      const key = queryKeys.preferenceLists.detail(vars.listId)
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<PreferenceListDetail>(key)
      queryClient.setQueryData<PreferenceListDetail>(
        key,
        (data) =>
          data && {
            ...data,
            entries: applyReorder(data.entries, vars.applicationIds),
          }
      )
      return { previous }
    },
    onError: (_error, vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(
          queryKeys.preferenceLists.detail(vars.listId),
          context.previous
        )
      }
    },
    onSettled: (_data, _error, vars) => {
      invalidateSharedEntries(queryClient, vars.listId)
    },
  })
}

// Personal-list mutations always act on the calling user's own entries —
// there's no owner param, since "personal" only ever means "mine" for
// writes. Reads come along for free in usePreferenceList's detail.personal_entries.

export function useUpsertPersonalPreferenceListEntry() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: {
      listId: string
      applicationId: string
      reasoning?: string
      opts?: RequestOptions
    }) =>
      upsertPreferenceListPersonalEntry(
        vars.listId,
        vars.applicationId,
        { reasoning: vars.reasoning },
        vars.opts
      ) as Promise<PreferenceListPersonalEntry>,
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.preferenceLists.detail(vars.listId),
      })
    },
  })
}

export function useDeletePersonalPreferenceListEntry() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: {
      listId: string
      applicationId: string
      opts?: RequestOptions
    }) =>
      deletePreferenceListPersonalEntry(
        vars.listId,
        vars.applicationId,
        vars.opts
      ),
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.preferenceLists.detail(vars.listId),
      })
    },
  })
}

export function useReorderPersonalPreferenceListEntries() {
  const queryClient = useQueryClient()
  // Writes are always "mine"; the optimistic update needs the nuid to avoid
  // reordering another owner's copy of the same applicant.
  const { data: currentUser } = useCurrentUser()
  return useMutation({
    mutationFn: (vars: {
      listId: string
      applicationIds: string[]
      opts?: RequestOptions
    }) =>
      reorderPreferenceListPersonalEntries(
        vars.listId,
        { application_ids: vars.applicationIds },
        vars.opts
      ) as Promise<PreferenceListPersonalEntryDetail[]>,
    onMutate: async (vars) => {
      const key = queryKeys.preferenceLists.detail(vars.listId)
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<PreferenceListDetail>(key)
      const ownerNuid = currentUser?.nuid
      if (!ownerNuid) return { previous }
      queryClient.setQueryData<PreferenceListDetail>(
        key,
        (data) =>
          data && {
            ...data,
            personal_entries: applyReorder(
              data.personal_entries,
              vars.applicationIds,
              (entry) => entry.owner_nuid === ownerNuid
            ),
          }
      )
      return { previous }
    },
    onError: (_error, vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(
          queryKeys.preferenceLists.detail(vars.listId),
          context.previous
        )
      }
    },
    onSettled: (_data, _error, vars) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.preferenceLists.detail(vars.listId),
      })
    },
  })
}

// The preference-list deadline is the Decisions step's preference_list deadline in the workflow.
function closesAt(w: WorkflowChange | undefined, roleId: string) {
  return w?.steps
    ?.find((s) => s.step === 'decisions')
    ?.openings?.find((o) => o.role_id === roleId)
    ?.deadlines?.find((d) => d.kind === 'preference_list')?.due_at
}

export function usePreferenceListDeadline(cycleId: string, roleId: string) {
  const q = useWorkflow(cycleId)
  return {
    ...q,
    data: q.data ? { closes_at: closesAt(q.data, roleId) } : undefined,
  }
}

function frozenBy(w: WorkflowChange | undefined, roleId: string) {
  const steps = w?.steps ?? []
  const next = steps[steps.findIndex((s) => s.step === 'decisions') + 1]
  if (!next || steps.every((s) => s.step !== 'decisions')) return undefined
  return next.openings?.some((o) => o.role_id === roleId && o.released_at)
    ? next.label
    : undefined
}

// The label of the step whose start froze each role's lists, matching the server's lock.
export function usePreferenceListFrozenBy(
  cycleId: string,
  roleIds: string[]
): Record<string, string | undefined> {
  const { data } = useWorkflow(cycleId)
  return useMemo(
    () => Object.fromEntries(roleIds.map((r) => [r, frozenBy(data, r)])),
    [roleIds, data]
  )
}

// Each role's closes_at for a cycle, keyed by role ID, from the one workflow read.
export function usePreferenceListDeadlines(
  cycleId: string,
  roleIds: string[]
): Record<string, string | undefined> {
  const { data } = useWorkflow(cycleId)
  return useMemo(
    () => Object.fromEntries(roleIds.map((r) => [r, closesAt(data, r)])),
    [roleIds, data]
  )
}

export function useSetPreferenceListDeadline() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: {
      cycleId: string
      roleId: string
      closesAt: string | null
      opts?: RequestOptions
    }) =>
      (vars.closesAt
        ? setOpeningDeadline(
            vars.cycleId,
            vars.roleId,
            'decisions',
            'preference_list',
            { due_at: vars.closesAt, hard: true },
            undefined,
            vars.opts
          )
        : clearOpeningDeadline(
            vars.cycleId,
            vars.roleId,
            'decisions',
            'preference_list',
            undefined,
            vars.opts
          )) as Promise<WorkflowChange>,
    onSuccess: (data, vars) => {
      queryClient.setQueryData(queryKeys.workflow.detail(vars.cycleId), data)
    },
  })
}

// Comments ride along in usePreferenceList's detail.comments — no separate
// query key, just invalidate the detail on create/edit.

export function useCreatePreferenceListComment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: {
      listId: string
      applicationId?: string
      body: string
      opts?: RequestOptions
    }) =>
      createPreferenceListComment(
        vars.listId,
        { application_id: vars.applicationId, body: vars.body },
        vars.opts
      ) as Promise<PreferenceListComment>,
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.preferenceLists.detail(vars.listId),
      })
    },
  })
}

export function useUpdatePreferenceListComment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: {
      listId: string
      commentId: string
      body: string
      opts?: RequestOptions
    }) =>
      updatePreferenceListComment(
        vars.listId,
        vars.commentId,
        { body: vars.body },
        vars.opts
      ) as Promise<PreferenceListComment>,
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.preferenceLists.detail(vars.listId),
      })
    },
  })
}
