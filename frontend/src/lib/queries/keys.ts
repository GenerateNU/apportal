// Central query key factory. Keep key shapes here so invalidation stays in
// sync across hooks — never hand-write a query key in a component.
import type {
  AnswerFilterParam,
  ApplicationStage,
  ReviewerRole,
} from '@/lib/api/types'

export const queryKeys = {
  users: {
    all: ['users'] as const,
    lists: () => [...queryKeys.users.all, 'list'] as const,
    list: (reviewerRole?: ReviewerRole) =>
      [...queryKeys.users.lists(), reviewerRole ?? 'any'] as const,
    details: () => [...queryKeys.users.all, 'detail'] as const,
    detail: (nuid: string) => [...queryKeys.users.details(), nuid] as const,
    // Keyed by the Supabase auth uid (not sent to the backend — /users/me
    // takes no params) purely so switching signed-in identities in the same
    // tab gets a fresh cache entry instead of showing the previous user's
    // cached profile under the new session.
    me: (uid: string) => [...queryKeys.users.all, 'me', uid] as const,
  },

  applicants: {
    all: ['applicants'] as const,
    details: () => [...queryKeys.applicants.all, 'detail'] as const,
    detail: (nuid: string) =>
      [...queryKeys.applicants.details(), nuid] as const,
  },

  applications: {
    all: ['applications'] as const,
    summary: (cycleId: string) =>
      [...queryKeys.applications.all, 'summary', cycleId] as const,
    lists: () => [...queryKeys.applications.all, 'list'] as const,
    list: (params?: {
      cycle_id?: string
      user_nuid?: string
      assigned_to?: string
      interviewer_nuid?: string
      recording_reviewer_nuid?: string
      stage?: ApplicationStage
      stages?: string
      role_id?: string
      role_ids?: string
      rating_filters?: string
      answer_filters?: AnswerFilterParam[]
      returner?: boolean | 'role'
      tag_ids?: string
      interview_answer_filters?: unknown[]
      score_filters?: unknown[]
      columns?: string
      sort?: string
    }) => [...queryKeys.applications.lists(), params ?? {}] as const,
    // Namespaced away from `list` because an infinite query caches
    // `{ pages, pageParams }` rather than a single response — sharing a key
    // with a plain list would put two different shapes in one entry.
    infiniteList: (params?: {
      cycle_id?: string
      user_nuid?: string
      assigned_to?: string
      stage?: ApplicationStage
      stages?: string
      role_id?: string
      role_ids?: string
      rating_filters?: string
      answer_filters?: AnswerFilterParam[]
      returner?: boolean | 'role'
      tag_ids?: string
      search?: string
      limit?: number
    }) =>
      [...queryKeys.applications.lists(), 'infinite', params ?? {}] as const,
    details: () => [...queryKeys.applications.all, 'detail'] as const,
    detail: (id: string) => [...queryKeys.applications.details(), id] as const,
  },

  branches: {
    all: ['branches'] as const,
    list: () => [...queryKeys.branches.all, 'list'] as const,
    details: () => [...queryKeys.branches.all, 'detail'] as const,
    detail: (id: string) => [...queryKeys.branches.details(), id] as const,
  },

  roles: {
    all: ['roles'] as const,
    lists: () => [...queryKeys.roles.all, 'list'] as const,
    list: (branchId?: string) =>
      [...queryKeys.roles.lists(), branchId ?? 'all'] as const,
  },

  tags: {
    all: ['tags'] as const,
    cycle: (cycleId: string) =>
      [...queryKeys.tags.all, 'cycle', cycleId] as const,
  },

  cycles: {
    all: ['cycles'] as const,
    lists: () => [...queryKeys.cycles.all, 'list'] as const,
    list: (params?: { status?: string; branch_id?: string }) =>
      [...queryKeys.cycles.lists(), params ?? {}] as const,
    details: () => [...queryKeys.cycles.all, 'detail'] as const,
    detail: (id: string) => [...queryKeys.cycles.details(), id] as const,
    templateSummary: (id: string) =>
      [...queryKeys.cycles.all, 'template-summary', id] as const,
  },

  applicationTemplates: {
    all: ['application-templates'] as const,
    details: () => [...queryKeys.applicationTemplates.all, 'detail'] as const,
    detail: (cycleId: string, roleId: string) =>
      [...queryKeys.applicationTemplates.details(), cycleId, roleId] as const,
    cycleList: (cycleId: string) =>
      [...queryKeys.applicationTemplates.all, 'cycle-list', cycleId] as const,
    openList: () =>
      [...queryKeys.applicationTemplates.all, 'open-list'] as const,
  },

  questions: {
    all: ['questions'] as const,
    lists: () => [...queryKeys.questions.all, 'list'] as const,
    list: (cycleId: string, roleId?: string) =>
      [...queryKeys.questions.lists(), cycleId, roleId ?? 'any'] as const,
  },

  reviewQuestions: {
    all: ['review-questions'] as const,
    lists: () => [...queryKeys.reviewQuestions.all, 'list'] as const,
    list: (cycleId: string, roleId?: string) =>
      [...queryKeys.reviewQuestions.lists(), cycleId, roleId ?? 'any'] as const,
  },

  candidateViews: {
    all: ['candidate-views'] as const,
    list: (cycleId: string, roleId: string) =>
      [...queryKeys.candidateViews.all, cycleId, roleId] as const,
    columns: (cycleId: string, roleId: string) =>
      [...queryKeys.candidateViews.all, 'columns', cycleId, roleId] as const,
  },

  interviewForms: {
    all: ['interview-forms'] as const,
    detail: (cycleId: string, roleId?: string) =>
      [...queryKeys.interviewForms.all, cycleId, roleId ?? 'any'] as const,
  },

  challenges: {
    all: ['challenges'] as const,
    lists: () => [...queryKeys.challenges.all, 'list'] as const,
    list: (cycleId: string, roleId?: string) =>
      [...queryKeys.challenges.lists(), cycleId, roleId ?? 'any'] as const,
  },

  answers: {
    all: ['answers'] as const,
    lists: () => [...queryKeys.answers.all, 'list'] as const,
    list: (applicationId: string) =>
      [...queryKeys.answers.lists(), applicationId] as const,
    // One entry per batch of applications fetched together. Keyed by the exact
    // id list so a batch stays cached as more are loaded alongside it.
    bulk: (applicationIds: string[]) =>
      [...queryKeys.answers.all, 'bulk', applicationIds] as const,
    tags: () => [...queryKeys.answers.all, 'tags'] as const,
  },

  submissions: {
    all: ['submissions'] as const,
    details: () => [...queryKeys.submissions.all, 'detail'] as const,
    detail: (applicationId: string) =>
      [...queryKeys.submissions.details(), applicationId] as const,
  },

  writtenReviews: {
    all: ['written-reviews'] as const,
    lists: () => [...queryKeys.writtenReviews.all, 'list'] as const,
    list: (applicationId: string) =>
      [...queryKeys.writtenReviews.lists(), applicationId] as const,
    bulks: () => [...queryKeys.writtenReviews.all, 'bulk'] as const,
    bulk: (applicationIds: string[]) =>
      [...queryKeys.writtenReviews.bulks(), applicationIds] as const,
  },

  chiefReviews: {
    all: ['chief-reviews'] as const,
    lists: () => [...queryKeys.chiefReviews.all, 'list'] as const,
    list: (applicationId: string) =>
      [...queryKeys.chiefReviews.lists(), applicationId] as const,
    // One entry per batch of applications fetched together. Keyed by the exact
    // id list so a batch stays cached as more are loaded alongside it.
    bulk: (applicationIds: string[]) =>
      [...queryKeys.chiefReviews.all, 'bulk', applicationIds] as const,
  },

  leadAssignments: {
    all: ['lead-assignments'] as const,
    lists: () => [...queryKeys.leadAssignments.all, 'list'] as const,
    list: (applicationId: string) =>
      [...queryKeys.leadAssignments.lists(), applicationId] as const,
  },

  // Assignment planning is read-only and driven by teams the chief types in,
  // so only the pool size (cycle × role) is cached; capacity and preview are
  // mutations keyed by the in-flight team layout rather than queries.

  interviews: {
    all: ['interviews'] as const,
    details: () => [...queryKeys.interviews.all, 'detail'] as const,
    detail: (applicationId: string, option = '') =>
      [...queryKeys.interviews.details(), applicationId, option] as const,
    // One entry per batch of applications fetched together. Keyed by the exact
    // id list so a batch stays cached as more are loaded alongside it.
    bulk: (applicationIds: string[]) =>
      [...queryKeys.interviews.all, 'bulk', applicationIds] as const,
  },

  notes: {
    all: ['application-notes'] as const,
    list: (applicationId: string) =>
      [...queryKeys.notes.all, applicationId] as const,
  },

  interviewComments: {
    all: ['interview-comments'] as const,
    lists: () => [...queryKeys.interviewComments.all, 'list'] as const,
    list: (applicationId: string) =>
      [...queryKeys.interviewComments.lists(), applicationId] as const,
  },

  // A single global record, not scoped to a cycle/application — the key just
  // Scoped like applicationTemplates below: one script per (cycle, role).
  interviewScript: {
    all: ['interview-script'] as const,
    details: () => [...queryKeys.interviewScript.all, 'detail'] as const,
    detail: (cycleId: string, roleId: string) =>
      [...queryKeys.interviewScript.details(), cycleId, roleId] as const,
    list: (cycleId: string, roleId: string) =>
      [...queryKeys.interviewScript.all, 'list', cycleId, roleId] as const,
    byId: (id: string) => [...queryKeys.interviewScript.all, 'id', id] as const,
  },

  recordingReviews: {
    all: ['recording-reviews'] as const,
    lists: () => [...queryKeys.recordingReviews.all, 'list'] as const,
    list: (applicationId: string) =>
      [...queryKeys.recordingReviews.lists(), applicationId] as const,
  },

  challenge: {
    all: ['challenge'] as const,
    detail: (nuid: string) => [...queryKeys.challenge.all, nuid] as const,
  },

  interviewReviewAssignments: {
    all: ['interview-review-assignments'] as const,
    // One entry per batch of applications fetched together. Keyed by the exact
    // id list so a batch stays cached as more are loaded alongside it.
    bulk: (applicationIds: string[]) =>
      [
        ...queryKeys.interviewReviewAssignments.all,
        'bulk',
        applicationIds,
      ] as const,
  },

  reviewGates: {
    all: ['review-gates'] as const,
    lists: () => [...queryKeys.reviewGates.all, 'list'] as const,
    list: (cycleId: string) =>
      [...queryKeys.reviewGates.lists(), cycleId] as const,
  },

  reviewerProgress: {
    all: ['reviewer-progress'] as const,
    lists: () => [...queryKeys.reviewerProgress.all, 'list'] as const,
    list: (cycleId: string, roleId?: string) =>
      [
        ...queryKeys.reviewerProgress.lists(),
        cycleId,
        roleId ?? 'all',
      ] as const,
  },

  preferenceLists: {
    all: ['preference-lists'] as const,
    lists: () => [...queryKeys.preferenceLists.all, 'list'] as const,
    list: (cycleId: string) =>
      [...queryKeys.preferenceLists.lists(), cycleId] as const,
    details: () => [...queryKeys.preferenceLists.all, 'detail'] as const,
    detail: (id: string) =>
      [...queryKeys.preferenceLists.details(), id] as const,
    // Every group's full detail for a cycle at once, for the chief/admin
    // "all groups side by side" board — a separate key from list()/detail(id)
    // since it carries a different shape (full PreferenceListDetail[]).
    allDetails: (cycleId: string) =>
      [...queryKeys.preferenceLists.all, 'all-details', cycleId] as const,
  },

  drafts: {
    all: ['drafts'] as const,
    board: (cycleId: string, roleId: string) =>
      [...queryKeys.drafts.all, 'board', cycleId, roleId] as const,
    boards: (cycleId: string, roleIds: string[]) =>
      [...queryKeys.drafts.all, 'boards', cycleId, ...roleIds] as const,
    // Every board in the cycle at once — what marks an applicant as taken
    // wherever they're still listed.
    drafted: (cycleId: string) =>
      [...queryKeys.drafts.all, 'drafted', cycleId] as const,
  },

  decisions: {
    all: ['decisions'] as const,
    lists: () => [...queryKeys.decisions.all, 'list'] as const,
    // Every filtered list for one cycle shares this prefix, so a write that
    // moves a row between filters can invalidate them all at once.
    listsForCycle: (cycleId: string) =>
      [...queryKeys.decisions.lists(), cycleId] as const,
    list: (
      cycleId: string,
      params?: {
        role_id?: string
        kind?: string
        interviewer_nuid?: string
        search?: string
      }
    ) => [...queryKeys.decisions.listsForCycle(cycleId), params ?? {}] as const,
    templates: (cycleId: string, roleId: string) =>
      [...queryKeys.decisions.all, 'templates', cycleId, roleId] as const,
    // One entry per batch of applications fetched together. Keyed by the exact
    // id list so a batch stays cached as more are loaded alongside it.
    context: (applicationIds: string[]) =>
      [...queryKeys.decisions.all, 'context', applicationIds] as const,
  },

  cycleStaff: {
    all: ['cycleStaff'] as const,
    mine: () => [...queryKeys.cycleStaff.all, 'mine'] as const,
    list: (cycleId: string) =>
      [...queryKeys.cycleStaff.all, 'list', cycleId] as const,
  },
  workflow: {
    all: ['workflow'] as const,
    detail: (cycleId: string) => [...queryKeys.workflow.all, cycleId] as const,
    steps: (cycleId: string) =>
      [...queryKeys.workflow.all, 'steps', cycleId] as const,
  },
  interviewBoard: {
    all: ['interview-board'] as const,
    detail: (cycleId: string) =>
      [...queryKeys.interviewBoard.all, cycleId] as const,
  },
  reviewConflicts: {
    all: ['review-conflicts'] as const,
    list: (cycleId: string) =>
      [...queryKeys.reviewConflicts.all, cycleId] as const,
  },
  reviewBoard: {
    all: ['review-board'] as const,
    detail: (cycleId: string) =>
      [...queryKeys.reviewBoard.all, cycleId] as const,
  },
  staffing: {
    all: ['staffing'] as const,
    detail: (cycleId: string) => [...queryKeys.staffing.all, cycleId] as const,
    candidates: (cycleId: string) =>
      [...queryKeys.staffing.detail(cycleId), 'candidates'] as const,
  },
  reviewRanking: {
    all: ['review-ranking'] as const,
    detail: (cycleId: string, roleId: string) =>
      [...queryKeys.reviewRanking.all, cycleId, roleId] as const,
  },
  meetingSlots: {
    all: ['meeting-slots'] as const,
    list: (cycleId: string) =>
      [...queryKeys.meetingSlots.all, cycleId] as const,
    staff: (cycleId: string) =>
      [...queryKeys.meetingSlots.all, 'staff', cycleId] as const,
  },
  interviewPanels: {
    all: ['interview-panels'] as const,
    list: (cycleId: string) =>
      [...queryKeys.interviewPanels.all, cycleId] as const,
  },
} as const
