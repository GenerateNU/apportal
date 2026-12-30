'use client'

import { scoreOutOf, averageLabel } from '@/lib/scores'
import { useIsChief } from '@/lib/queries/cycle-staff'
import { useState } from 'react'
import { cn } from '@/lib/utils'
import Link from 'next/link'
import { recordingEmbed } from '@/lib/recording-embed'
import {
  ExternalLink,
  FileText,
  Play,
  Users,
  Video,
  X,
  type LucideIcon,
} from 'lucide-react'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { LoadingText } from '@/components/ui/loading-text'
import { PageHeader } from '@/components/ui/page-header'
import { SectionLabel } from '@/components/ui/section-label'
import { ApplicationNotes } from '@/components/ApplicationNotes'
import { ReturnerBadge } from '@/components/ReturnerBadge'
import { AnswerTags } from '@/components/AnswerTags'
import { CandidateTags } from '@/components/CandidateTags'
import type {
  ApplicationStage,
  ReviewQuestion,
  WrittenReviewDetail,
} from '@/lib/api/types'
import { useAnswerTags, useAnswers } from '@/lib/queries/answers'
import { useApplicant } from '@/lib/queries/applicants'
import { useInterviewComments } from '@/lib/queries/interview-comments'
import {
  useApplicationInterviews,
  useInterview,
} from '@/lib/queries/interviews'
import { conductHref } from '@/lib/queries/interview-board'
import { useWorkflow } from '@/lib/queries/workflow'
import { useQuestions } from '@/lib/queries/questions'
import { useRecordingReviews } from '@/lib/queries/recording-reviews'
import { useReviewQuestions } from '@/lib/queries/review-questions'
import { useChiefs, useCurrentUser, useLeads } from '@/lib/queries/users'
import { useApplications, useApplication } from '@/lib/queries/applications'
import { useWrittenReviews } from '@/lib/queries/written-reviews'
import { formatDate } from '@/lib/utils'
import { RATING_COLORS, RATING_LABEL } from '@/lib/interview-ratings'
import { ChallengeCard } from './ChallengeCard'
import { ORDERED_STAGES, stageBadge, stageLabel } from './constants'
import { StageSelect } from './StageSelect'
import { ResponseField } from './ResponseField'
import { ReviewTeam } from './ReviewTeam'
import { RejectButton } from './RejectButton'
import { WithdrawButton } from './WithdrawButton'
import { SkipReviewButton } from './SkipReviewButton'
import { InterviewFormAnswers } from '@/app/(portal)/(staff)/my-interviews/[id]/components/InterviewFormAnswers'
import { useRoleLookup } from '@/lib/queries/roles'
import { Fact } from '@/components/ui/facts'
import { formatDeadline } from '@/lib/deadline'
import { ReturnerPicker } from './ReturnerPicker'

const SECTION_CLASS = 'flex flex-col gap-3 p-5'

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function LinkChip({
  href,
  icon: Icon,
  label,
}: {
  href?: string | null
  icon: LucideIcon
  label: string
}) {
  if (!href) {
    return (
      <span className="text-text-faint inline-flex h-7 items-center gap-1.5 px-1 text-xs">
        <Icon size={13} />
        No {label.toLowerCase()}
      </span>
    )
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      title={href}
      className="text-ink inline-flex h-7 max-w-56 items-center gap-1.5 rounded-md border border-gray-200 bg-white px-2 text-xs transition-colors hover:bg-gray-50"
    >
      <Icon size={13} className="text-text-subtle shrink-0" />
      <span className="font-medium">{label}</span>
      <span className="text-text-muted truncate">{hostOf(href)}</span>
      <ExternalLink size={11} className="text-text-subtle shrink-0" />
    </a>
  )
}

// Mean of a review's scored answers, on the 0-10 scale score questions use.
// Null when nothing in it was scored.
function scoreAverage(answers: { score?: number }[]) {
  const scores = answers
    .map((a) => a.score)
    .filter((s): s is number => s != null)
  if (scores.length === 0) return null
  return scores.reduce((sum, s) => sum + s, 0) / scores.length
}

// A single "everything about this applicant" view — application answers,
// lead reviews, the interview write-up/rating, recording reviews, and the
// open comment thread — so a reviewer doesn't have to hop between separate
// pages to get the full picture. Deliberately excludes chief review data,
// which stays on its own page. Shared between the applications table's
// slide-over drawer and the full applicant page; each data source is fetched
// fresh on mount here (a single applicant's worth, not a per-row batch), the
// same way the interview/review detail pages already do.
const reached = (stage: ApplicationStage | undefined, from: ApplicationStage) =>
  !!stage &&
  ORDERED_STAGES.indexOf(stage) >= ORDERED_STAGES.indexOf(from) &&
  stage !== 'rejected' &&
  stage !== 'withdrawn'

export function sectionsReached({
  stage,
  reviewsUnlocked,
  hasReviews,
  hasInterview,
}: {
  stage?: ApplicationStage
  reviewsUnlocked: boolean
  hasReviews: boolean
  hasInterview: boolean
}) {
  return {
    reviews: reviewsUnlocked || hasReviews || reached(stage, 'lead_review'),
    interview: hasInterview || reached(stage, 'interview'),
  }
}

export type OverviewSection =
  'notes' | 'interview' | 'application' | 'reviews' | 'comments'

export function ApplicantOverview({
  applicationId,
  cycleId,
  role,
  applicantNuid,
  stage: initialStage,
  hideHeader = false,
  section,
}: {
  applicationId: string
  cycleId: string
  role: string
  applicantNuid: string
  stage?: ApplicationStage
  hideHeader?: boolean
  // A list renders only those; an empty list renders just the header.
  section?: OverviewSection | OverviewSection[]
}) {
  const { roleLabel, roleChipClass } = useRoleLookup()
  const { data: applicant } = useApplicant(applicantNuid)
  const { data: application } = useApplication(applicationId)
  // The prop is from the server render; the query refetches after a stage change.
  const stage = application?.stage ?? initialStage
  const answerTags = useAnswerTags(hideHeader ? [] : [applicationId])
  const { data: answers = [], isLoading: answersLoading } =
    useAnswers(applicationId)
  const { data: questions = [], isLoading: questionsLoading } = useQuestions(
    cycleId,
    role
  )
  const { data: leads = [] } = useLeads()
  const { data: chiefs = [] } = useChiefs()

  const nameByNuid = new Map<string, string>()
  for (const u of [...leads, ...chiefs]) nameByNuid.set(u.nuid, u.full_name)

  // Lead reviews: the backend already withholds other reviewers' answers
  // from a plain lead until a chief releases them for this cycle/role, same
  // gating the lead-review page itself relies on.
  const { data: reviewQuestions = [] } = useReviewQuestions(cycleId, role)
  const { data: writtenReviews = [], isLoading: writtenReviewsLoading } =
    useWrittenReviews(applicationId)

  const [pickedOption, setPickedOption] = useState<string>()
  const { data: interviews = [] } = useApplicationInterviews(applicationId)
  const { data: interview, isLoading: interviewLoading } = useInterview(
    applicationId,
    pickedOption
  )
  const { data: allRecordingReviews = [] } = useRecordingReviews(
    interview ? applicationId : ''
  )
  const recordingReviews = allRecordingReviews.filter(
    (r) => r.interview_id === interview?.id
  )
  const { data: comments = [] } = useInterviewComments(applicationId)
  const { data: me } = useCurrentUser()
  const canEditAnswers =
    !!me?.roles.includes('admin') && !!stage && stage !== 'draft'
  const { data: myReviewQueue = [] } = useApplications(
    { assigned_to: me?.nuid ?? '', cycle_id: cycleId },
    undefined,
    { enabled: !!me?.nuid && !!cycleId }
  )
  const isChief = useIsChief()
  const canOpenInterview =
    isChief ||
    !!interview?.interviewers.some((iv) => iv.interviewer_nuid === me?.nuid) ||
    recordingReviews.some((r) => r.reviewer_nuid === me?.nuid)
  const canOpenReview =
    isChief || myReviewQueue.some((a) => a.id === applicationId)
  const { data: workflow } = useWorkflow(isChief ? cycleId : '')
  const { reviews: showReviews, interview: showInterview } = sectionsReached({
    stage,
    reviewsUnlocked:
      !!workflow &&
      (workflow.steps ?? []).find((s) => s.step === 'reviews')?.status !==
        'locked',
    hasReviews: writtenReviews.length > 0,
    hasInterview: !!interview,
  })

  const show = (s: OverviewSection) => !section || [section].flat().includes(s)
  const [playing, setPlaying] = useState(false)
  const embed = interview?.recording_url
    ? recordingEmbed(interview.recording_url)
    : null
  const leadAvg = scoreAverage(writtenReviews.flatMap((r) => r.answers))

  return (
    <div className="flex flex-col gap-6">
      {!hideHeader && (
        <div className="flex items-start gap-4">
          <Avatar name={applicant?.full_name ?? ''} size="lg" />
          <div className="min-w-0">
            <PageHeader
              crumbSpace={false}
              title={applicant?.full_name ?? 'Applicant'}
              subtitle={
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {applicant?.email}
                  <AnswerTags tags={answerTags[applicationId]} />
                </span>
              }
            />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge className={roleChipClass(role)}>{roleLabel(role)}</Badge>
              {stage &&
                (isChief ? (
                  <StageSelect
                    applicationId={applicationId}
                    cycleId={cycleId}
                    name={applicant?.full_name}
                    stage={stage}
                  />
                ) : (
                  <Badge className={stageBadge[stage]}>
                    {stageLabel[stage]}
                  </Badge>
                ))}
              {interview?.rating && (
                <Badge
                  className={`${RATING_COLORS[interview.rating].bg} ${RATING_COLORS[interview.rating].text}`}
                >
                  {RATING_LABEL[interview.rating]}
                </Badge>
              )}
              {application?.returner && (
                <ReturnerBadge
                  kind={application.returner_kind}
                  sameRole={application.role_returner}
                  showLabel
                />
              )}
              {isChief && application && (
                <ReturnerPicker
                  applicationId={applicationId}
                  applicantNuid={applicantNuid}
                  kind={application.returner_kind}
                  derived={application.returner}
                />
              )}
              <CandidateTags
                applicationId={applicationId}
                cycleId={cycleId}
                tagIds={application?.tag_ids}
              />
            </div>
          </div>
          {isChief && (
            <div className="ml-auto flex shrink-0 gap-2">
              <SkipReviewButton
                applicationId={applicationId}
                cycleId={cycleId}
                stage={stage}
              />
              <RejectButton
                applicationId={applicationId}
                cycleId={cycleId}
                name={applicant?.full_name}
                stage={stage}
              />
              <WithdrawButton
                applicationId={applicationId}
                cycleId={cycleId}
                name={applicant?.full_name}
                stage={stage}
              />
            </div>
          )}
        </div>
      )}

      {show('notes') && (
        <Card className={SECTION_CLASS}>
          <SectionLabel>Notes</SectionLabel>
          <ApplicationNotes applicationId={applicationId} />
        </Card>
      )}

      {/* Directly under the name: for a draft call this is what people open
          the drawer to read, and the write-ups run long enough that putting it
          after the application answers means scrolling past everything else. */}
      {show('interview') && showInterview && (
        <Card className={SECTION_CLASS}>
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <SectionLabel>Interview review</SectionLabel>
              {interviews.length > 1 &&
                interviews.map((iv) => (
                  <button
                    key={iv.id}
                    type="button"
                    onClick={() => setPickedOption(iv.route_option)}
                    className={cn(
                      'rounded border px-2 py-0.5 text-xs font-medium',
                      iv.id === interview?.id
                        ? 'border-ink bg-ink text-white'
                        : 'text-text-muted hover:text-ink border-gray-200'
                    )}
                  >
                    {iv.route_option || 'Interview'}
                  </button>
                ))}
            </span>
            {canOpenInterview && (
              <Link
                href={conductHref(applicationId, interview?.route_option)}
                className="text-ink text-xs hover:underline"
              >
                Open interview page →
              </Link>
            )}
          </div>
          {interviewLoading ? (
            <LoadingText />
          ) : !interview ? (
            <p className="text-text-faint text-sm">Not yet interviewed.</p>
          ) : (
            <div className="flex flex-col gap-6 text-sm">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {interview.rating ? (
                  <Badge
                    className={`${RATING_COLORS[interview.rating].bg} ${RATING_COLORS[interview.rating].text}`}
                  >
                    {RATING_LABEL[interview.rating]}
                  </Badge>
                ) : (
                  <span className="text-text-faint text-xs">Not rated yet</span>
                )}
                {interview.interviewers.length > 0 && (
                  <Fact icon={Users} className="text-text-default">
                    {interview.interviewers
                      .map(
                        (iv) =>
                          iv.interviewer_name ??
                          nameByNuid.get(iv.interviewer_nuid) ??
                          iv.interviewer_nuid
                      )
                      .join(', ')}
                  </Fact>
                )}
                <span className="text-text-muted text-xs">
                  {interview.submitted_at
                    ? `Submitted ${formatDate(interview.submitted_at)}`
                    : 'Form not submitted'}
                </span>
              </div>
              <div className="-mt-3 flex flex-wrap items-center gap-2">
                {embed && interview.recording_url ? (
                  <span className="inline-flex h-7 items-center rounded-md border border-gray-200 bg-white text-xs">
                    <button
                      type="button"
                      onClick={() => setPlaying((p) => !p)}
                      aria-expanded={playing}
                      className="text-ink inline-flex h-full items-center gap-1.5 rounded-l-md px-2 font-medium transition-colors hover:bg-gray-50"
                    >
                      {playing ? (
                        <X size={13} className="text-text-subtle" />
                      ) : (
                        <Play size={13} className="text-text-subtle" />
                      )}
                      {playing ? 'Hide recording' : 'Play recording'}
                    </button>
                    <a
                      href={interview.recording_url}
                      target="_blank"
                      rel="noreferrer"
                      title={`Open in new tab: ${interview.recording_url}`}
                      aria-label="Open recording in new tab"
                      className="text-text-subtle hover:text-ink inline-flex h-full items-center rounded-r-md border-l border-gray-200 px-2 transition-colors hover:bg-gray-50"
                    >
                      <ExternalLink size={11} />
                    </a>
                  </span>
                ) : (
                  <LinkChip
                    href={interview.recording_url}
                    icon={Video}
                    label="Recording"
                  />
                )}
                <LinkChip
                  href={interview.notes_url}
                  icon={FileText}
                  label="Notes"
                />
              </div>

              {playing && embed && (
                <div className="aspect-video w-full overflow-hidden border border-gray-200 bg-black">
                  {embed.kind === 'video' ? (
                    <video
                      src={embed.src}
                      controls
                      autoPlay
                      className="size-full"
                    />
                  ) : (
                    <iframe
                      src={embed.src}
                      title="Interview recording"
                      allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                      allowFullScreen
                      referrerPolicy="strict-origin-when-cross-origin"
                      className="size-full"
                    />
                  )}
                </div>
              )}

              <section className="flex flex-col gap-3">
                <SectionLabel as="h3">Interview form</SectionLabel>
                {interview.answers?.length ? (
                  <InterviewFormAnswers
                    cycleId={cycleId}
                    role={role}
                    answers={interview.answers}
                    heading={false}
                  />
                ) : (
                  <p className="text-text-faint">Not filled out yet.</p>
                )}
              </section>

              <section className="flex flex-col gap-3 border-t border-gray-100 pt-5">
                <SectionLabel as="h3">
                  Recording reviews
                  {recordingReviews.length > 0 &&
                    ` (${recordingReviews.length})`}
                </SectionLabel>
                {recordingReviews.length === 0 ? (
                  <p className="text-text-faint">No reviews yet.</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-gray-100">
                    {recordingReviews.map((r) => (
                      <li
                        key={r.id}
                        className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0"
                      >
                        <span className="text-ink text-xs font-medium">
                          {r.reviewer_name ||
                            nameByNuid.get(r.reviewer_nuid) ||
                            r.reviewer_nuid}
                        </span>
                        <p className="text-text-default whitespace-pre-wrap">
                          {r.writeup ?? (
                            <span className="text-text-faint">
                              Not submitted yet.
                            </span>
                          )}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
        </Card>
      )}

      {show('application') && (
        <>
          <ChallengeCard
            applicantNuid={applicantNuid}
            applicationId={applicationId}
            cycleId={cycleId}
            role={role}
          />

          <Card className={SECTION_CLASS}>
            <SectionLabel>Application</SectionLabel>
            {answersLoading || questionsLoading ? (
              <LoadingText />
            ) : (
              <div className="space-y-4">
                {questions.map((q, i) => (
                  <ResponseField
                    key={q.id}
                    question={q}
                    answer={answers.find((a) => a.question_id === q.id)}
                    applicable
                    editable={
                      canEditAnswers ? { applicationId, index: i } : undefined
                    }
                  />
                ))}
              </div>
            )}
          </Card>
        </>
      )}

      {show('reviews') && showReviews && (
        <Card className={SECTION_CLASS}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <SectionLabel>Lead reviews</SectionLabel>
              {leadAvg != null && (
                <Badge className="text-text-default">
                  {averageLabel(leadAvg, reviewQuestions)}
                </Badge>
              )}
            </div>
            {canOpenReview && !isChief && (
              <Link
                href={`/my-reviews/${applicationId}`}
                className="text-ink text-xs hover:underline"
              >
                Open review page →
              </Link>
            )}
          </div>
          {isChief && (
            <ReviewTeam
              applicationId={applicationId}
              applicantName={applicant?.full_name ?? 'this applicant'}
              me={me?.nuid}
              isChief={isChief}
              reviews={writtenReviews}
              nameByNuid={nameByNuid}
            />
          )}
          {writtenReviewsLoading ? (
            <LoadingText />
          ) : writtenReviews.length === 0 ? (
            <p className="text-text-faint text-sm">No lead reviews yet.</p>
          ) : (
            <ReviewsBreakdown
              reviews={writtenReviews}
              questions={reviewQuestions}
            />
          )}
        </Card>
      )}

      {show('comments') && (
        <Card className={SECTION_CLASS}>
          <SectionLabel>Comments</SectionLabel>
          {comments.length === 0 ? (
            <p className="text-text-faint text-sm">No comments yet.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {comments.map((c) => (
                <Card key={c.id} variant="flat">
                  <p className="text-text-muted text-xs">
                    {c.author_name || c.author_nuid}
                  </p>
                  <p className="text-text-default mt-1 text-sm whitespace-pre-wrap">
                    {c.body}
                  </p>
                  <p className="text-text-faint mt-1.5 text-xs">
                    {formatDeadline(new Date(c.created_at))}
                  </p>
                </Card>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  )
}

function ReviewsBreakdown({
  reviews,
  questions,
}: {
  reviews: WrittenReviewDetail[]
  questions: ReviewQuestion[]
}) {
  const answerOf = (r: WrittenReviewDetail, qid: string) =>
    r.answers.find((a) => a.review_question_id === qid)
  const scored = questions.filter((q) => q.question_type === 'score')
  const written = questions.filter((q) => q.question_type !== 'score')
  const nameOf = (r: WrittenReviewDetail) => r.reviewer_name || r.reviewer_nuid
  const textOf = (a: ReturnType<typeof answerOf>) =>
    a?.answer_options?.length ? a.answer_options.join(', ') : a?.answer_text

  return (
    <div className="flex flex-col gap-6">
      {scored.length > 0 && (
        <div className="overflow-x-auto border border-gray-200">
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr className="text-text-muted text-left text-xs">
                <th className="px-3 py-2 font-medium">Question</th>
                {reviews.map((r) => (
                  <th
                    key={r.id}
                    className="px-3 py-2 text-right font-medium whitespace-nowrap"
                  >
                    {nameOf(r)}
                  </th>
                ))}
                <th className="text-ink px-3 py-2 text-right font-semibold">
                  Avg
                </th>
              </tr>
            </thead>
            <tbody>
              {scored.map((q) => {
                const avg = scoreAverage(
                  reviews.map((r) => answerOf(r, q.id) ?? {})
                )
                return (
                  <tr key={q.id} className="border-t border-gray-100">
                    <td className="text-text-default px-3 py-2">
                      {q.question_text}
                    </td>
                    {reviews.map((r) => {
                      const score = answerOf(r, q.id)?.score
                      return (
                        <td
                          key={r.id}
                          className="text-text-default px-3 py-2 text-right tabular-nums"
                        >
                          {score != null ? (
                            scoreOutOf(score, q)
                          ) : (
                            <span className="text-text-faint">–</span>
                          )}
                        </td>
                      )
                    })}
                    <td className="text-ink px-3 py-2 text-right font-medium tabular-nums">
                      {avg != null ? avg.toFixed(1) : '–'}
                    </td>
                  </tr>
                )
              })}
              <tr className="border-t border-gray-200 bg-gray-50">
                <td className="text-ink px-3 py-2 font-medium">Overall</td>
                {reviews.map((r) => {
                  const avg = scoreAverage(r.answers)
                  return (
                    <td
                      key={r.id}
                      className="text-ink px-3 py-2 text-right font-medium tabular-nums"
                    >
                      {avg != null ? avg.toFixed(1) : '–'}
                    </td>
                  )
                })}
                <td className="text-ink px-3 py-2 text-right font-semibold tabular-nums">
                  {(() => {
                    const avg = scoreAverage(reviews.flatMap((r) => r.answers))
                    return avg != null ? avg.toFixed(1) : '–'
                  })()}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {written.map((q) => {
        const rows = reviews
          .map((r) => ({ r, text: textOf(answerOf(r, q.id)) }))
          .filter((x) => x.text)
        if (rows.length === 0) return null
        return (
          <section key={q.id} className="flex flex-col gap-2">
            <h3 className="text-ink text-sm font-medium">{q.question_text}</h3>
            <ul className="flex flex-col divide-y divide-gray-100">
              {rows.map(({ r, text }) => (
                <li
                  key={r.id}
                  className="flex flex-col gap-0.5 py-2 first:pt-0 last:pb-0"
                >
                  <span className="text-text-muted text-xs">{nameOf(r)}</span>
                  <p className="text-text-default text-sm whitespace-pre-wrap">
                    {text}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
