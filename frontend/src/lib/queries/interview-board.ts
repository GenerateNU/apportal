import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  addInterviewReviewer,
  addInterviewer,
  removeInterviewReviewer,
  removeInterviewer,
  unassignAllInterviewReviewers,
  unassignAllInterviewers,
} from '@/generated/interview-assignments/interview-assignments'
import {
  autoPlanInterviews,
  getInterviewBoard,
  listInterviewRatings,
} from '@/generated/interview-planning/interview-planning'
import type { InterviewBoardRow } from '@/generated/model/interviewBoardRow'
import type { InterviewPlan } from '@/generated/model/interviewPlan'
import type { InterviewRating } from '@/lib/api/types'
import { queryKeys } from './keys'

export type Person = {
  assignmentId: string
  nuid: string
  name: string
  done: boolean
}

// One interview: an applicant interviewing for two disciplines has two entries.
export type InterviewEntry = {
  key: string
  applicationId: string
  option: string
  applicantNuid: string
  name: string
  email: string
  roleId: string
  stage: string
  submittedAt?: string
  returner: boolean
  roleReturner: boolean
  returnerKind: string | null
  requestedAt?: string
  scheduledAt?: string
  scriptId?: string
  started: boolean
  done: boolean
  rating?: InterviewRating
  interviewers: Person[]
  reviewers: Person[]
  available: string[]
}

const people = (xs?: InterviewBoardRow['interviewers'] | null): Person[] =>
  (xs ?? []).map((x) => ({
    assignmentId: x.assignment_id,
    nuid: x.nuid,
    name: x.full_name,
    done: x.done,
  }))

// history also keeps everyone interviewed who has since moved on, for progress pages.
export function useInterviewBoard(
  cycleId: string,
  { history = false }: { history?: boolean } = {}
) {
  return useQuery({
    queryKey: history
      ? [...queryKeys.interviewBoard.detail(cycleId), 'history']
      : queryKeys.interviewBoard.detail(cycleId),
    queryFn: async () =>
      (
        ((await getInterviewBoard(cycleId, history ? { history } : undefined))
          ?.rows ?? []) as InterviewBoardRow[]
      ).map((r): InterviewEntry => ({
        key: interviewKey(r.application_id, r.route_option),
        applicationId: r.application_id,
        option: r.route_option ?? '',
        applicantNuid: r.applicant_nuid,
        name: r.full_name,
        email: r.email,
        roleId: r.role_id,
        stage: r.stage,
        returner: r.returner,
        roleReturner: r.role_returner,
        returnerKind: r.returner_kind ?? null,
        requestedAt: r.requested_at,
        scheduledAt: r.scheduled_at,
        scriptId: r.script_id,
        started: r.started,
        done: r.done,
        rating: r.rating,
        interviewers: people(r.interviewers),
        reviewers: people(r.recording_reviewers),
        available: r.slot_ids ?? [],
      })),
    enabled: !!cycleId,
  })
}

export const interviewKey = (applicationId: string, option?: string) =>
  option ? `${applicationId}:${option}` : applicationId

export const interviewLabel = (name: string, option?: string) =>
  option ? `${name} · ${option}` : name

// Where an interviewer writes up one interview.
export const conductHref = (applicationId: string, option?: string) =>
  `/my-interviews/${applicationId}${option ? `?option=${encodeURIComponent(option)}` : ''}`

export type RatingEntry = Pick<
  InterviewEntry,
  | 'key'
  | 'applicationId'
  | 'option'
  | 'name'
  | 'roleId'
  | 'stage'
  | 'rating'
  | 'done'
> & { interviewers: { nuid: string; name: string }[] }

// The ratings slice of the board, readable by leads too.
export function useInterviewRatings(cycleId: string) {
  return useQuery({
    queryKey: [...queryKeys.interviewBoard.detail(cycleId), 'ratings'],
    queryFn: async () =>
      ((await listInterviewRatings(cycleId))?.rows ?? []).map(
        (r): RatingEntry => ({
          key: interviewKey(r.application_id, r.route_option),
          applicationId: r.application_id,
          option: r.route_option ?? '',
          name: r.full_name,
          roleId: r.role_id,
          stage: r.stage,
          rating: r.rating,
          done: r.done,
          interviewers: (r.interviewers ?? []).map((x) => ({
            nuid: x.nuid,
            name: x.full_name,
          })),
        })
      ),
    enabled: !!cycleId,
  })
}

export type Kind = 'interviewers' | 'reviewers'

export function useInterviewBoardMutations(cycleId: string) {
  const queryClient = useQueryClient()
  const refresh = () => {
    queryClient.invalidateQueries({
      queryKey: queryKeys.interviewBoard.detail(cycleId),
    })
    queryClient.invalidateQueries({ queryKey: queryKeys.interviews.all })
  }
  return {
    add: useMutation({
      mutationFn: async (v: {
        kind: Kind
        applicationId: string
        option?: string
        nuid: string
      }) => {
        const route_option = v.option || undefined
        if (v.kind === 'interviewers')
          await addInterviewer(v.applicationId, {
            interviewer_nuid: v.nuid,
            route_option,
          })
        else
          await addInterviewReviewer(v.applicationId, {
            reviewer_nuid: v.nuid,
            route_option,
          })
      },
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: async (v: { kind: Kind; assignmentId: string }) => {
        if (v.kind === 'interviewers') await removeInterviewer(v.assignmentId)
        else await removeInterviewReviewer(v.assignmentId)
      },
      onSuccess: refresh,
    }),
    clear: useMutation({
      mutationFn: async (v: { roleId: string; reviewers: boolean }) => {
        if (v.reviewers)
          await unassignAllInterviewReviewers(cycleId, { role_id: v.roleId })
        await unassignAllInterviewers(cycleId, { role_id: v.roleId })
      },
      onSuccess: refresh,
    }),
    auto: useMutation({
      mutationFn: async (v: {
        roleIds: string[]
        withRecording: boolean
        byPanel: boolean
        matchSlots: boolean
        dryRun: boolean
        ignoreRouting?: boolean
      }) =>
        (await autoPlanInterviews(
          cycleId,
          {
            role_ids: v.roleIds,
            with_recording: v.withRecording,
            by_panel: v.byPanel,
            match_slots: v.matchSlots,
            ignore_routing: v.ignoreRouting,
          },
          { dry_run: v.dryRun }
        )) as InterviewPlan,
      onSuccess: (_, v) => {
        if (!v.dryRun) refresh()
      },
    }),
  }
}
