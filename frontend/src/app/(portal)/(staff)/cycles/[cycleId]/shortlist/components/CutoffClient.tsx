'use client'

import { AnswerTags } from '@/components/AnswerTags'
import { useAnswerTags } from '@/lib/queries/answers'
import { Fragment, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  Check,
  MessageSquare,
  RotateCcw,
  TriangleAlert,
  X,
} from 'lucide-react'
import { PAGE_SHELL } from '@/components/ui/page-shell'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { LoadingText } from '@/components/ui/loading-text'
import { PageHeader } from '@/components/ui/page-header'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/components/ui/toast'
import { apiErrorDetail } from '@/lib/api/client'
import { useStaffAccess } from '@/lib/queries/cycle-staff'
import { useApplications } from '@/lib/queries/applications'
import {
  type CutoffMode,
  useReviewRanking,
  useAdvanceShortlist,
  useSetCutoff,
  useClearOverrides,
  useSetCutoffOverride,
} from '@/lib/queries/review-ranking'
import { useReviewQuestions } from '@/lib/queries/review-questions'
import { cn } from '@/lib/utils'
import {
  perApplicant,
  released as isReleased,
  useCycleSteps,
  useWorkflow,
} from '@/lib/queries/workflow'
import { useReviewBoard } from '@/lib/queries/reviewer-pools'
import { useCycleScope } from '@/hooks/useCycleScope'
import { ApplicationDetail } from '@/app/(portal)/(staff)/cycles/[cycleId]/applicants/components/ApplicationDetail'
import {
  ADVANCEABLE_STAGES,
  type CutoffDraft,
  laneView,
  previewEntries,
} from './cutoff'
import type { ReviewRankingEntry } from '@/generated/model/reviewRankingEntry'
import { useCycleHref } from '@/hooks/useCycleHref'
import { useStoredFlag } from '@/hooks/useStoredFlag'
import {
  useChiefCommentCounts,
  useChiefReviewsByApplicationIds,
} from '@/lib/queries/chief-reviews'
import { CHIEF_VOTE_BY_VALUE, type ChiefVote } from '@/lib/chief-votes'
import { useCurrentUser } from '@/lib/queries/users'
import { Tooltip } from '@/components/Tooltip'
import { ChiefVoteSummary, useCycleChiefNuids } from './ChiefVotes'
import { RejectManyButton } from './RejectManyButton'
import { useRouter } from 'next/navigation'
import { Breadcrumbs } from '@/components/ui/breadcrumbs'
import { PositionList } from '../../components/PositionList'
import {
  type PositionState,
  usePositions,
} from '../../assign-reviewers/components/ReviewsClient'

const STAGE_LABEL: Record<string, string> = {
  interview: 'Interview',
  interview_scheduled: 'Interview',
  interview_conducted: 'Interview',
  interview_review: 'Interview review',
  selection: 'Decisions',
  accepted: 'Accepted',
  rejected: 'Rejected',
}

export function CutoffClient({ roleId }: { roleId?: string }) {
  const toCycle = useCycleHref()
  const scope = useCycleScope()
  const name = roleId ? scope.roles.roleLabel(roleId) : ''

  return (
    <div className={PAGE_SHELL}>
      <PageHeader
        back={
          roleId ? (
            <Breadcrumbs
              items={[
                { label: 'Shortlist', href: toCycle('/cycle/shortlist') },
                { label: name },
              ]}
            />
          ) : undefined
        }
        title={roleId ? name : 'Shortlist'}
        subtitle="Applicants selected to advance to the next round, ranked by score."
      />
      {!scope.cycleId ? (
        scope.isLoading ? (
          <LoadingText />
        ) : (
          <EmptyState title="Pick a cycle with at least one opening" />
        )
      ) : roleId ? (
        <Ranking
          key={`${scope.cycleId}:${roleId}`}
          cycleId={scope.cycleId}
          roleId={roleId}
        />
      ) : (
        <ShortlistOverview cycleId={scope.cycleId} />
      )}
    </div>
  )
}

function ShortlistOverview({ cycleId }: { cycleId: string }) {
  const toCycle = useCycleHref()
  const router = useRouter()
  const { positions, isLoading } = usePositions()
  const { data: board = [] } = useReviewBoard(cycleId, { history: true })
  const only = positions.length === 1 ? positions[0].roleId : null
  useEffect(() => {
    if (only) router.replace(toCycle(`/cycle/shortlist/${only}`))
  }, [only, router, toCycle])
  if (only || isLoading) return <LoadingText />
  if (positions.length === 0)
    return <EmptyState title="Pick a cycle with at least one opening" />

  function status(p: PositionState) {
    const moved = board.some(
      (r) =>
        r.roleId === p.roleId &&
        !ADVANCEABLE_STAGES.has(r.stage) &&
        r.stage !== 'rejected' &&
        r.stage !== 'withdrawn'
    )
    if (moved)
      return <Badge className="bg-green-50 text-green-700">Shortlisted</Badge>
    if (p.reviews === 0)
      return <Badge className="text-text-muted">Not started</Badge>
    const closed = !!p.reviewClosesAt && p.reviewClosesAt < new Date()
    if (p.reviewed < p.reviews && !closed)
      return (
        <Badge className="bg-amber-50 text-amber-700">Waiting on reviews</Badge>
      )
    return (
      <Badge className="bg-blue-50 text-blue-700">Ready to shortlist</Badge>
    )
  }

  return (
    <PositionList
      columns={[
        { label: 'Applicants' },
        { label: 'Reviews in' },
        { label: 'Status', width: 'minmax(10rem,1.2fr)' },
      ]}
      rows={positions.map((p) => ({
        id: p.roleId,
        name: p.name,
        href: toCycle(`/cycle/shortlist/${p.roleId}`),
        cells: [
          p.applicants,
          <span key="reviews" className="tabular-nums">
            {p.reviewed}
            <span className="text-text-subtle"> / {p.reviews}</span>
          </span>,
          status(p),
        ],
      }))}
    />
  )
}

function Ranking({ cycleId, roleId }: { cycleId: string; roleId: string }) {
  const toCycle = useCycleHref()
  const router = useRouter()
  const toast = useToast()
  const { data: ranking, isLoading } = useReviewRanking(cycleId, roleId)
  const { data: applications = [] } = useApplications({
    cycle_id: cycleId,
    role_id: roleId,
  })
  const { data: steps = [] } = useCycleSteps(cycleId)
  const { data: questions = [], isLoading: questionsLoading } =
    useReviewQuestions(cycleId, roleId)
  const { data: board = [], isLoading: boardLoading } = useReviewBoard(cycleId)
  const { data: workflow, isLoading: workflowLoading } = useWorkflow(cycleId)
  const { isAdmin } = useStaffAccess()
  const { mutate: saveCutoff, isPending: saving } = useSetCutoff(
    cycleId,
    roleId
  )
  const setOverride = useSetCutoffOverride(cycleId, roleId)
  const clearOverrides = useClearOverrides(cycleId, roleId)
  const advance = useAdvanceShortlist(cycleId, roleId)

  // Routed openings rank each option on its own, with its own cutoff.
  const options = ranking?.options ?? []
  const split = options.length > 0
  const lanes = split
    ? [
        ...options,
        ...((ranking?.entries ?? []).some((e) =>
          e.option_scores?.some((o) => o.option === '')
        )
          ? ['']
          : []),
      ]
    : []
  const [lanePick, setLanePick] = useState<string | null>(null)
  const lane = split
    ? lanePick !== null && lanes.includes(lanePick)
      ? lanePick
      : options[0]
    : null
  const laneKey = lane ?? ''
  const savedCutoff = split
    ? ranking?.cutoffs?.find((c) => (c.option ?? '') === laneKey)
    : ranking?.cutoff
  const saved: CutoffDraft = savedCutoff
    ? { mode: savedCutoff.mode as CutoffMode, value: savedCutoff.value }
    : { mode: 'none', value: 0 }
  const [draft, setDraft] = useState<CutoffDraft | null>(null)
  const [interviewFor, setInterviewFor] = useState<Record<string, string[]>>({})
  const current = draft ?? saved
  const dirty =
    !!draft && (draft.mode !== saved.mode || draft.value !== saved.value)
  const [confirmAdvance, setConfirmAdvance] = useState(false)
  const [rejectRest, setRejectRest] = useState(false)
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    if (!dirty || Number.isNaN(current.value)) return
    const t = setTimeout(
      () =>
        saveCutoff(
          {
            option: laneKey,
            cutoff:
              current.mode === 'none'
                ? null
                : { mode: current.mode, value: current.value },
          },
          { onError: (err) => toast(apiErrorDetail(err), { variant: 'error' }) }
        ),
      500
    )
    return () => clearTimeout(t)
  }, [dirty, current.mode, current.value, laneKey, saveCutoff, toast])

  function pickLane(next: string) {
    if (dirty && !Number.isNaN(current.value))
      saveCutoff(
        {
          option: laneKey,
          cutoff:
            current.mode === 'none'
              ? null
              : { mode: current.mode, value: current.value },
        },
        { onError: (err) => toast(apiErrorDetail(err), { variant: 'error' }) }
      )
    setDraft(null)
    setLanePick(next)
  }

  const required = perApplicant(steps, 'reviews', 'reviewer')
  const order = steps.filter((s) => s.enabled).map((s) => s.step)
  const nextLabel =
    steps.find((s) => s.step === order[order.indexOf('reviews') + 1])?.label ??
    'the next step'

  const byId = useMemo(
    () => new Map(applications.map((a) => [a.id, a])),
    [applications]
  )
  const entries = useMemo(
    () => previewEntries(laneView(ranking?.entries ?? [], lane), current),
    [ranking, lane, current]
  )
  // Picks span every option, with this one's cutoff previewed.
  const overall = useMemo(() => {
    const here = new Map(entries.map((e) => [e.application_id, e.included]))
    return (ranking?.entries ?? []).map((e) => ({
      ...e,
      included: here.get(e.application_id) ?? e.included,
    }))
  }, [ranking, entries])
  const scored = questions.some((q) => q.question_type === 'score' && q.ranked)

  const chiefNuids = useCycleChiefNuids(cycleId)
  const [showVotes, setShowVotes] = useStoredFlag('shortlist-chief-votes', true)
  const entryIds = useMemo(
    () => overall.map((e) => e.application_id),
    [overall]
  )
  const { data: me } = useCurrentUser()
  const { data: chiefReviews } = useChiefReviewsByApplicationIds(entryIds)
  const commentCounts = useChiefCommentCounts(entryIds)
  const answerTags = useAnswerTags(entryIds)
  const rows = entries

  const inReview = overall.filter((e) => ADVANCEABLE_STAGES.has(e.stage))
  const picked = inReview.filter((e) => e.included)
  const laneInReview = entries.filter((e) => ADVANCEABLE_STAGES.has(e.stage))
  const lanePicked = laneInReview.filter((e) => e.included)
  // Mid-review only the picked with every review in move on; the rest wait in review.
  const rolling = !ranking?.reviews_in
  const toAdvance = picked.filter((e) => e.reviews_complete)
  const leftBehind = inReview.length - toAdvance.length
  const willReject = !rolling && leftBehind > 0 && rejectRest
  const waiting = picked.length - toAdvance.length
  const handPicked = inReview.filter((e) => e.override !== undefined).length
  const isOut = (stage: string) => stage === 'rejected' || stage === 'withdrawn'
  const rejected = overall.filter((e) => isOut(e.stage)).length
  const movedOn = overall.length - inReview.length - rejected

  // Who passed (or, picked by hand, applied for) more than one option chooses which to interview for.
  const candidates = (e: ReviewRankingEntry) => {
    const own = (e.option_scores ?? []).filter((o) => o.option !== '')
    const passed = own.filter((o) => o.above_cutoff)
    return (passed.length ? passed : own).sort(
      (a, b) =>
        (b.normalized_score ?? -Infinity) - (a.normalized_score ?? -Infinity)
    )
  }
  const ambiguous = split
    ? toAdvance.filter((e) => candidates(e).length > 1)
    : []
  const choiceFor = (e: ReviewRankingEntry) =>
    interviewFor[e.application_id] ?? candidates(e).map((o) => o.option)
  const ranked = entries.filter((e) => e.rank != null).length
  const votedIn = laneInReview.filter((e) => e.above_cutoff).length
  const aboveCount = entries.filter((e) => e.above_cutoff).length
  const lastAbove = entries.reduce(
    (last, e, i) => (e.above_cutoff ? i : last),
    -1
  )

  // Picking a rule drops hand-picks, so the checks show exactly who it selects.
  async function setMode(mode: CutoffDraft['mode']) {
    if (mode !== 'none' && mode !== current.mode && handPicked > 0) {
      try {
        await clearOverrides.mutateAsync()
        toast(`Cleared ${handPicked} hand-picked`)
      } catch (err) {
        toast(apiErrorDetail(err), { variant: 'error' })
        return
      }
    }
    setDraft({
      mode,
      value:
        mode === current.mode
          ? current.value
          : mode === 'top_n'
            ? Math.min(ranked, 20)
            : mode === 'chief_votes'
              ? 2
              : 0,
    })
  }

  async function toggle(e: (typeof entries)[number]) {
    const next = !e.included
    try {
      await setOverride.mutateAsync({
        applicationId: e.application_id,
        included: next === e.passes ? null : next,
      })
    } catch (err) {
      toast(apiErrorDetail(err), { variant: 'error' })
    }
  }

  async function selectAllOrNone() {
    setDraft(
      lanePicked.length
        ? { mode: 'none', value: 0 }
        : { mode: 'top_n', value: ranked }
    )
    try {
      await clearOverrides.mutateAsync()
    } catch (err) {
      toast(apiErrorDetail(err), { variant: 'error' })
    }
  }

  async function reset(applicationId: string) {
    try {
      await setOverride.mutateAsync({ applicationId, included: null })
    } catch (err) {
      toast(apiErrorDetail(err), { variant: 'error' })
    }
  }

  async function advanceAll() {
    try {
      const moved = (
        await advance.mutateAsync({
          applicationIds: toAdvance.map((e) => e.application_id),
          interviewOptions: Object.fromEntries(
            ambiguous.map((e) => [e.application_id, choiceFor(e)])
          ),
          keepRest: !willReject,
        })
      )?.moved
      setConfirmAdvance(false)
      const count = moved?.length ?? toAdvance.length
      toast(`Moved ${count} to ${nextLabel}`)
    } catch (err) {
      toast(apiErrorDetail(err), { variant: 'error' })
    }
  }

  if (isLoading || questionsLoading || boardLoading || workflowLoading)
    return <LoadingText />

  const assigned = board
    .filter((r) => r.roleId === roleId)
    .flatMap((r) => r.reviewers)
  if (
    inReview.length > 0 &&
    !isAdmin &&
    !isReleased(workflow, 'reviews', roleId)
  ) {
    return (
      <EmptyState
        title="Shortlist opens once reviews are released"
        description={
          assigned.length === 0
            ? 'Assign reviewers and release reviews first.'
            : 'Release reviews for this opening first.'
        }
        action={
          <Link
            href={toCycle('/cycle/assign-reviewers')}
            className="text-ink inline-flex items-center gap-1 text-sm font-medium hover:underline"
          >
            {assigned.length === 0 ? 'Assign reviewers' : 'Release reviews'}{' '}
            <ArrowRight size={14} />
          </Link>
        }
      />
    )
  }

  if (overall.length === 0) {
    return (
      <>
        <EmptyState
          title="No applicants for this opening yet"
          description="Once reviews come in, applicants show up here ranked."
        />
      </>
    )
  }

  const opened = open ? byId.get(open) : undefined

  return (
    <div className="flex flex-col gap-4">
      {!scored ? (
        <Notice>
          No score question counts toward the ranking yet.{' '}
          <Link
            href={toCycle('/cycle/review-forms')}
            className="font-medium underline"
          >
            Edit the review form
          </Link>
        </Notice>
      ) : null}

      <Card padding="none">
        {split && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-gray-100 px-4 py-2">
            {lanes.map((l) => (
              <button
                key={l || 'none'}
                type="button"
                onClick={() => pickLane(l)}
                className={cn(
                  'border px-2.5 py-1 text-sm transition-colors',
                  l === lane
                    ? 'border-ink bg-ink text-white'
                    : 'text-text-muted hover:border-ink border-gray-200 bg-white'
                )}
              >
                {l || 'No discipline'}
                <span className="ml-1.5 text-xs tabular-nums opacity-70">
                  {
                    (ranking?.entries ?? []).filter((e) =>
                      e.option_scores?.some((o) => o.option === l)
                    ).length
                  }
                </span>
              </button>
            ))}
            <span className="text-text-subtle ml-auto text-xs">
              Each is ranked on its own reviews, with its own cutoff.
            </span>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3 border-b border-gray-100 px-4 py-3">
          <span className="text-ink text-sm">
            Advance{split ? ` from ${laneKey || 'no discipline'}` : ''}
          </span>
          <Select
            value={current.mode}
            onValueChange={(v) => setMode(v as CutoffDraft['mode'])}
          >
            <SelectTrigger
              className="h-9 w-auto gap-2"
              aria-label="How to pick"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="top_n">the top</SelectItem>
              <SelectItem value="min_score">
                everyone scoring at least
              </SelectItem>
              <SelectItem value="chief_votes">
                everyone with at least
              </SelectItem>
              <SelectItem value="none">only who I check</SelectItem>
            </SelectContent>
          </Select>
          {current.mode !== 'none' && (
            <Input
              type="number"
              step={current.mode === 'min_score' ? 0.1 : 1}
              min={
                current.mode === 'top_n'
                  ? 0
                  : current.mode === 'chief_votes'
                    ? 1
                    : undefined
              }
              value={Number.isNaN(current.value) ? '' : current.value}
              onChange={(e) =>
                setDraft({ ...current, value: e.target.valueAsNumber })
              }
              className="h-9 w-20"
              aria-label="Cutoff value"
            />
          )}
          {current.mode === 'chief_votes' && (
            <span className="text-ink text-sm">
              chief votes to interview
              <span className="text-text-muted">
                {' '}
                · {votedIn} in review {votedIn === 1 ? 'has' : 'have'} that
              </span>
            </span>
          )}
          {current.mode === 'top_n' && aboveCount > current.value && (
            <span className="text-text-muted text-sm">
              {aboveCount} with ties
            </span>
          )}
          <span className="text-text-subtle ml-auto text-xs">
            {dirty || saving ? 'Saving…' : 'Saved'}
          </span>
          <label className="text-ink flex items-center gap-2 text-sm">
            <Checkbox
              checked={showVotes}
              onCheckedChange={(v) => setShowVotes(v === true)}
            />
            Show chief votes
          </label>
          <RejectManyButton
            cycleId={cycleId}
            rows={laneInReview.map((e) => ({
              id: e.application_id,
              rank: e.rank ?? null,
              name: byId.get(e.application_id)?.full_name ?? 'Applicant',
              picked: e.included,
            }))}
          />
          <Button size="sm" asChild>
            <Link href={toCycle(`/cycle/shortlist/${roleId}/vote`)}>
              Vote
              <ArrowRight />
            </Link>
          </Button>
        </div>

        <div className="max-h-[60vh] overflow-auto">
          <table className="w-full text-sm">
            <thead className="font-display text-ink/60 sticky top-0 z-10 border-b border-gray-200 bg-gray-50 text-left text-[11px] tracking-wider uppercase [&_th]:font-normal">
              <tr>
                <th className="w-10 px-3 py-2">
                  <Checkbox
                    checked={
                      lanePicked.length === 0
                        ? false
                        : lanePicked.length === laneInReview.length
                          ? true
                          : 'indeterminate'
                    }
                    disabled={
                      clearOverrides.isPending || laneInReview.length === 0
                    }
                    onCheckedChange={selectAllOrNone}
                    aria-label={
                      lanePicked.length ? 'Select no one' : 'Select everyone'
                    }
                  />
                </th>
                <th className="w-10 px-2 py-2">#</th>
                <th className="px-3 py-2">Applicant</th>
                <th className="px-3 py-2 text-right">Average</th>
                <th className="px-3 py-2 text-right">Z-score</th>
                <th className="px-3 py-2">You</th>
                <th className="px-2 py-2" aria-label="Chief comments">
                  <MessageSquare size={13} />
                </th>
                {showVotes && <th className="py-2 pr-3 pl-6">Chief votes</th>}
                <th className="w-40 px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((e, i) => {
                const app = byId.get(e.application_id)
                const advanceable = ADVANCEABLE_STAGES.has(e.stage)
                const incomplete = required > 0 && e.review_count < required
                return (
                  <Fragment key={e.application_id}>
                    <tr
                      onClick={() =>
                        advanceable
                          ? router.push(
                              toCycle(
                                `/cycle/shortlist/${roleId}/${e.application_id}`
                              )
                            )
                          : setOpen(e.application_id)
                      }
                      className={cn(
                        'cursor-pointer border-b border-gray-100 transition-colors hover:bg-gray-50',
                        !e.included && advanceable && 'text-text-muted'
                      )}
                    >
                      <td
                        className="px-3 py-2"
                        onClick={(ev) => ev.stopPropagation()}
                      >
                        {isOut(e.stage) ? (
                          <span
                            role="img"
                            aria-label={STAGE_LABEL[e.stage] ?? e.stage}
                            className="flex size-4 items-center justify-center border border-red-300 bg-red-50 text-red-600"
                          >
                            <X className="size-3.5" />
                          </span>
                        ) : (
                          <Checkbox
                            checked={advanceable ? e.included : true}
                            disabled={!advanceable || setOverride.isPending}
                            onCheckedChange={() => toggle(e)}
                            aria-label={`Advance ${app?.full_name ?? 'applicant'}`}
                          />
                        )}
                      </td>
                      <td className="text-text-subtle px-2 py-2 tabular-nums">
                        {e.rank == null
                          ? '—'
                          : i > 0 &&
                              entries[i - 1].normalized_score ===
                                e.normalized_score
                            ? '='
                            : e.rank}
                      </td>
                      <td
                        className={cn(
                          'px-3 py-2 font-medium',
                          isOut(e.stage)
                            ? 'text-text-subtle'
                            : e.included || !advanceable
                              ? 'text-ink'
                              : 'text-text-muted'
                        )}
                      >
                        <span className="flex items-center gap-2">
                          {app?.full_name ?? 'Applicant'}
                          <AnswerTags tags={answerTags[e.application_id]} />
                          {split &&
                            (e.option_scores ?? [])
                              .filter((o) => o.option !== laneKey && o.option)
                              .map((o) => (
                                <span
                                  key={o.option}
                                  title={`${o.option}: ${o.normalized_score?.toFixed(2) ?? 'no score yet'}`}
                                  className={cn(
                                    'border px-1.5 text-[10px] font-normal',
                                    o.above_cutoff
                                      ? 'border-emerald-300 text-emerald-700'
                                      : 'text-text-subtle border-gray-200'
                                  )}
                                >
                                  {o.option}
                                  {o.above_cutoff ? ' ✓' : ''}
                                </span>
                              ))}
                          {incomplete && advanceable && (
                            <span className="text-xs font-normal text-amber-600">
                              {required - e.review_count} review
                              {required - e.review_count === 1 ? '' : 's'}{' '}
                              missing
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="text-text-muted px-3 py-2 text-right tabular-nums">
                        {e.scaled_average != null
                          ? `${Math.round(e.scaled_average * 100)}%`
                          : '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">
                        {e.normalized_score != null
                          ? e.normalized_score.toFixed(2)
                          : '—'}
                      </td>
                      <td className="px-3 py-2">
                        {advanceable && (
                          <MyVote
                            vote={
                              chiefReviews[e.application_id]?.find(
                                (r) => r.reviewer_nuid === me?.nuid
                              )?.vote
                            }
                          />
                        )}
                      </td>
                      <td className="text-text-muted px-2 py-2 text-xs tabular-nums">
                        {commentCounts[e.application_id] ? (
                          <span
                            className="inline-flex items-center gap-1"
                            title={`${commentCounts[e.application_id]} chief comment${commentCounts[e.application_id] === 1 ? '' : 's'}`}
                          >
                            <MessageSquare size={12} />
                            {commentCounts[e.application_id]}
                          </span>
                        ) : null}
                      </td>
                      {showVotes && (
                        <td className="py-2 pr-3 pl-6">
                          <ChiefVoteSummary
                            reviews={chiefReviews[e.application_id] ?? []}
                            chiefNuids={chiefNuids}
                          />
                        </td>
                      )}
                      <td
                        className="px-3 py-2 text-right"
                        onClick={(ev) => ev.stopPropagation()}
                      >
                        {!advanceable ? (
                          <Badge size="sm">
                            {STAGE_LABEL[e.stage] ?? e.stage}
                          </Badge>
                        ) : (
                          e.override !== undefined && (
                            <span className="text-text-muted inline-flex items-center gap-1 text-xs">
                              {e.override ? 'Added by hand' : 'Left out'}
                              <Button
                                variant="ghost"
                                size="icon-xs"
                                aria-label="Undo"
                                title="Let the cutoff decide"
                                disabled={setOverride.isPending}
                                onClick={() => reset(e.application_id)}
                              >
                                <RotateCcw />
                              </Button>
                            </span>
                          )
                        )}
                      </td>
                    </tr>
                    {i === lastAbove &&
                      (current.mode === 'top_n' ||
                        current.mode === 'min_score') && (
                        <tr>
                          <td colSpan={showVotes ? 9 : 8} className="p-0">
                            <div className="border-ink text-ink flex items-center gap-3 border-t-2 border-dashed px-3 py-0.5 text-[10px] font-semibold tracking-wider uppercase">
                              Cutoff
                            </div>
                          </td>
                        </tr>
                      )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-4 py-3">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            {picked.length > 0 ? (
              <span>
                <span className="text-ink font-semibold">{picked.length}</span>{' '}
                <span className="text-text-muted">selected</span>
                {waiting > 0 && (
                  <span className="ml-3 text-amber-600">
                    {waiting} waiting on reviews
                  </span>
                )}
                {handPicked > 0 && (
                  <span className="text-text-muted ml-3">
                    {handPicked} changed by hand
                  </span>
                )}
              </span>
            ) : movedOn > 0 || rejected > 0 ? (
              <span className="text-ink inline-flex items-center gap-1.5">
                {movedOn > 0 && (
                  <>
                    <Check size={14} className="text-emerald-600" />
                    {movedOn} moved on
                  </>
                )}
                {rejected > 0 && (
                  <span
                    className={cn('text-text-muted', movedOn > 0 && 'ml-1.5')}
                  >
                    {rejected} rejected
                  </span>
                )}
              </span>
            ) : null}
            <span className="text-text-muted text-xs">
              Z-scores adjust for reviewer bias.
            </span>
          </span>
          <Button
            size="lg"
            disabled={
              toAdvance.length === 0 || dirty || saving || advance.isPending
            }
            onClick={() => {
              setRejectRest(false)
              setConfirmAdvance(true)
            }}
          >
            Advance {toAdvance.length || ''} to {nextLabel.toLowerCase()}
            <ArrowRight />
          </Button>
        </div>
      </Card>

      <ConfirmDialog
        open={confirmAdvance}
        onOpenChange={setConfirmAdvance}
        title={`Advance ${toAdvance.length} to ${nextLabel}?`}
        description={
          rolling
            ? `Everyone else stays in review${waiting > 0 ? `, including ${waiting} picked who are still waiting on reviews` : ''}. You can advance more as their reviews come in.`
            : leftBehind === 0
              ? 'Reviews is marked done.'
              : willReject
                ? `${leftBehind} not picked will be rejected, and Reviews is marked done.`
                : `The ${leftBehind} not picked stay in review, so you can advance more later.`
        }
        confirmLabel={willReject ? 'Advance and reject the rest' : 'Advance'}
        confirmVariant={willReject ? 'destructive' : 'default'}
        pending={advance.isPending}
        onConfirm={advanceAll}
      >
        {!rolling && leftBehind > 0 && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={rejectRest}
              onChange={(e) => setRejectRest(e.target.checked)}
              className="accent-ink h-3.5 w-3.5"
            />
            Also reject the {leftBehind} not picked
          </label>
        )}
        {ambiguous.length > 0 && (
          <div className="flex max-h-64 flex-col gap-2 overflow-y-auto">
            <p className="text-text-muted text-sm">
              These passed more than one discipline. Each gets a separate
              interview for every discipline ticked:
            </p>
            {ambiguous.map((e) => (
              <div
                key={e.application_id}
                className="flex items-center justify-between gap-3 text-sm"
              >
                <span className="text-ink truncate">
                  {byId.get(e.application_id)?.full_name ?? 'Applicant'}
                </span>
                <div className="flex flex-wrap justify-end gap-3">
                  {candidates(e).map((o) => {
                    const picked = choiceFor(e)
                    return (
                      <label
                        key={o.option}
                        className="flex items-center gap-1.5"
                      >
                        <Checkbox
                          checked={picked.includes(o.option)}
                          onCheckedChange={(v) =>
                            setInterviewFor((m) => ({
                              ...m,
                              [e.application_id]:
                                v === true
                                  ? [...picked, o.option]
                                  : picked.length > 1
                                    ? picked.filter((p) => p !== o.option)
                                    : picked,
                            }))
                          }
                        />
                        {o.option}
                        {o.normalized_score != null
                          ? ` · ${o.normalized_score.toFixed(2)}`
                          : ''}
                      </label>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </ConfirmDialog>

      {opened && (
        <ApplicationDetail
          applicant={{
            id: opened.id,
            nuid: opened.user_nuid,
            fullName: opened.full_name,
            email: opened.email,
            role: opened.role_id,
            cycleId,
            stage: opened.stage,
            submittedAt: opened.submitted_at,
            returner: opened.returner,
            roleReturner: opened.role_returner,
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  )
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-2 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
      <TriangleAlert size={14} className="shrink-0" />
      <span>{children}</span>
    </p>
  )
}

function MyVote({ vote }: { vote?: ChiefVote | null }) {
  const v = vote ? CHIEF_VOTE_BY_VALUE.get(vote) : undefined
  if (!v) {
    return <span className="text-xs text-amber-600">Not voted</span>
  }
  return (
    <Tooltip label={`You voted ${v.label}`}>
      <span className="text-text-muted inline-flex items-center gap-1 text-xs">
        <span className={cn('size-2 rounded-full', v.dot)} />
        <Check size={12} />
      </span>
    </Tooltip>
  )
}
