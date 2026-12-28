'use client'

import { useState } from 'react'
import { ChevronDown, ExternalLink } from 'lucide-react'
import type { ChallengeResult } from '@/lib/api/types'
import type { ChallengeRun } from '@/generated/model'
import { useChallengeResult } from '@/lib/queries/challenge'
import { useChallenges } from '@/lib/queries/challenges'
import { useSubmission } from '@/lib/queries/submissions'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { PanelHeading } from '@/components/ui/panel-heading'
import { SectionLabel } from '@/components/ui/section-label'
import { Skeleton } from '@/components/ui/skeleton'
import { Stats } from '@/components/ui/facts'
import { cn, formatDate } from '@/lib/utils'
import { formatDeadline } from '@/lib/deadline'

const TRACK_LABEL: Record<string, string> = {
  backend: 'Backend',
  frontend: 'Frontend',
}

const LINK_CLASS =
  'text-ink inline-flex min-w-0 items-center gap-1 text-sm hover:underline'

function displayUrl(url: string): string {
  try {
    const u = new URL(url)
    return `${u.host}${u.pathname === '/' ? '' : u.pathname}`
  } catch {
    return url
  }
}

function ago(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000)
  if (mins < 60) return `${Math.max(mins, 1)}m ago`
  const hours = Math.round(mins / 60)
  if (hours < 48) return `${hours}h ago`
  return `${Math.round(hours / 24)}d ago`
}

const pct = (n?: number) => (n == null ? '—' : `${n.toFixed(1)}%`)

function hasResult(r: ChallengeResult | null | undefined) {
  return !!(r && (r.github_username || r.repo || r.candidate))
}

// The interview page shows a Challenge tab only when there's something to put in it.
export function useHasChallenge(cycleId: string, role: string, nuid: string) {
  const { data: challenges = [] } = useChallenges(cycleId, role)
  const { data: result } = useChallengeResult(nuid)
  return challenges.length > 0 || hasResult(result)
}

export function ChallengeCard({
  applicantNuid,
  applicationId,
  cycleId,
  role,
  bare = false,
}: {
  applicantNuid: string
  applicationId: string
  cycleId: string
  role: string
  bare?: boolean
}) {
  const { data: challenges = [] } = useChallenges(cycleId, role)
  const { data: result, isLoading, isError } = useChallengeResult(applicantNuid)
  const { data: submission, isLoading: submissionLoading } =
    useSubmission(applicationId)

  if (challenges.length === 0 && !hasResult(result) && !isError) return null

  const candidate = result?.candidate
  const tracks = candidate?.tracks ?? []
  const body = (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        {bare ? (
          <PanelHeading>Technical challenge</PanelHeading>
        ) : (
          <SectionLabel>Technical challenge</SectionLabel>
        )}
        {challenges.map((c) => (
          <div
            key={c.id}
            className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"
          >
            <div className="flex flex-col">
              <span className="text-ink text-base font-semibold">{c.name}</span>
              {c.due_at && (
                <span className="text-text-muted text-xs">
                  Due {formatDeadline(new Date(c.due_at))}
                </span>
              )}
            </div>
            {c.challenge_url && (
              <a
                href={c.challenge_url}
                target="_blank"
                rel="noreferrer"
                className={LINK_CLASS}
              >
                Prompt
                <ExternalLink size={12} />
              </a>
            )}
          </div>
        ))}
      </div>

      {isError && (
        <p className="text-text-muted text-sm">
          Couldn&apos;t reach the challenge server.
        </p>
      )}

      {isLoading ? (
        <Skeleton className="h-16 w-full" />
      ) : (
        result && (
          <>
            <Row label="Challenge">
              {tracks.length > 0 ? (
                <span className="flex flex-wrap gap-1.5">
                  {tracks.map((t) => (
                    <Badge key={t} size="sm">
                      {TRACK_LABEL[t] ?? t}
                    </Badge>
                  ))}
                </span>
              ) : (
                <span className="text-text-faint text-sm">
                  {candidate ? 'Registered, no requests yet' : 'Not started'}
                </span>
              )}
            </Row>

            <Row label="Repo">
              {result.repo ? (
                <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <a
                    href={result.repo.url}
                    target="_blank"
                    rel="noreferrer"
                    className={LINK_CLASS}
                  >
                    <span className="truncate">{result.repo.name}</span>
                    <ExternalLink size={12} className="shrink-0" />
                  </a>
                  <span className="text-text-muted text-xs">
                    {new Date(result.repo.pushed_at).getTime() -
                      new Date(result.repo.created_at).getTime() <
                    60_000
                      ? 'No pushes yet'
                      : `Last push ${ago(result.repo.pushed_at)}`}
                  </span>
                </span>
              ) : (
                <span className="text-text-faint text-sm">
                  {!result.github_username
                    ? 'No GitHub link in their application'
                    : result.repos_checked
                      ? `No repo for @${result.github_username}`
                      : `Couldn't check GitHub for @${result.github_username}`}
                </span>
              )}
            </Row>
          </>
        )
      )}

      {challenges.length > 0 && (
        <Row label="Submission">
          {submissionLoading ? (
            <Skeleton className="h-4 w-40" />
          ) : submission ? (
            <a
              href={submission.submission_url}
              target="_blank"
              rel="noreferrer"
              className={LINK_CLASS}
            >
              <span className="truncate">
                {displayUrl(submission.submission_url)}
              </span>
              <ExternalLink size={12} className="shrink-0" />
            </a>
          ) : (
            <span className="text-text-faint text-sm">Not submitted</span>
          )}
        </Row>
      )}

      {candidate && candidate.run_count > 0 && (
        <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
          <span className="flex flex-col gap-1">
            <span className="font-display text-ink text-4xl leading-none font-bold">
              {pct(candidate.best_accuracy)}
            </span>
            <span className="font-display text-text-subtle text-[10px] font-bold tracking-[0.12em] uppercase">
              Best accuracy
            </span>
          </span>
          <Stats
            className="text-ink pb-0.5"
            items={[
              { label: 'Last finished', value: pct(candidate.last_accuracy) },
              {
                label: 'Runs finished',
                value: `${candidate.finished_runs} of ${candidate.run_count}`,
              },
              { label: 'Requests', value: candidate.backend_requests },
            ]}
          />
        </div>
      )}

      {candidate?.runs && candidate.runs.length > 0 && (
        <RunHistory runs={candidate.runs} advances={candidate.advances} />
      )}

      {candidate && (
        <Stats
          className="text-ink"
          items={[
            candidate.frontend_requests > 0 && {
              label: 'Frontend requests',
              value: candidate.frontend_requests,
            },
            {
              label: 'Last active',
              value: candidate.last_active_at
                ? ago(candidate.last_active_at)
                : '—',
            },
            {
              label: 'Registered',
              value: formatDate(candidate.registered_at),
            },
          ]}
        />
      )}
    </div>
  )

  return bare ? body : <Card className="p-5">{body}</Card>
}

function RunHistory({
  runs,
  advances,
}: {
  runs: ChallengeRun[]
  advances: number
}) {
  const [open, setOpen] = useState(false)
  const best = runs.reduce<ChallengeRun | undefined>(
    (b, r) =>
      r.accuracy != null && (b?.accuracy == null || r.accuracy > b.accuracy)
        ? r
        : b,
    undefined
  )
  const cols = 'grid grid-cols-[1.2fr_1fr_0.8fr_0.7fr_0.7fr] gap-x-3'
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="text-text-muted hover:text-ink inline-flex w-fit items-center gap-1 text-xs font-medium transition-colors"
      >
        <ChevronDown
          size={14}
          className={cn('transition-transform', open ? '' : '-rotate-90')}
        />
        Run history ({runs.length})
      </button>
      {open && (
        <div className="border border-gray-200 text-xs">
          <div
            className={cn(
              cols,
              'font-display text-ink/60 border-b border-gray-200 bg-gray-50 px-3 py-2 text-[10px] tracking-wider uppercase'
            )}
          >
            <span>Started</span>
            <span>Progress</span>
            <span className="text-right">Accuracy</span>
            <span className="text-right">Score</span>
            <span className="text-right">Requests</span>
          </div>
          <ul className="max-h-72 overflow-y-auto">
            {runs.map((r) => (
              <li
                key={r.id}
                className={cn(
                  cols,
                  'text-ink items-baseline border-b border-gray-100 px-3 py-2 tabular-nums last:border-b-0'
                )}
              >
                <span title={new Date(r.created_at).toLocaleString()}>
                  {ago(r.created_at)}
                </span>
                <span className="flex items-center gap-1.5">
                  {r.status === 'finished' ? (
                    'Finished'
                  ) : (
                    <span className="text-text-muted">
                      Day {r.advance} of {advances}
                    </span>
                  )}
                  {r === best && <Badge size="sm">Best</Badge>}
                </span>
                <span className="text-right">{pct(r.accuracy)}</span>
                <span className="text-right">{pct(r.score)}</span>
                <span className="text-right">{r.request_count}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function Row({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="flex items-baseline gap-4 border-b border-gray-100 pb-3">
      <span className="font-display text-text-subtle w-24 shrink-0 text-[11px] tracking-wider uppercase">
        {label}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}
