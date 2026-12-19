'use client'

import { ArrowRight, Loader2, Users } from 'lucide-react'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { ReturnerBadge } from '@/components/ReturnerBadge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LoadingText } from '@/components/ui/loading-text'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { SectionLabel } from '@/components/ui/section-label'
import type {
  ApplicationSummary,
  DraftBoard,
  PreferenceListDetail,
} from '@/lib/api/types'
import { roundOf } from './snake'
import { Fact, Stats } from '@/components/ui/facts'

// What the operator actually drives during the draft: whose turn it is, that
// team's own ranked list to pick down, and a search over the rest of the pool
// for when they go off-list. Given top billing on the page because it's the
// one thing a room full of people is looking at.
export function OnTheClockPanel({
  board,
  teamList,
  teamListLoading,
  pool,
  takenByApplicationId,
  canPick,
  onPick,
  picking,
  error,
}: {
  board: DraftBoard
  // The on-the-clock team's preference list, once it's loaded. Absent for a
  // lead who isn't in that group — the list is membership-gated, so the
  // request 404s rather than handing over another group's ranking.
  teamList?: PreferenceListDetail
  teamListLoading: boolean
  pool: ApplicationSummary[]
  // Application id -> the team that already took them, across every board.
  takenByApplicationId: Record<string, string>
  // Only the operator picks; everyone else is following along.
  canPick: boolean
  onPick: (applicationId: string) => void
  picking: boolean
  error?: string
}) {
  const team = board.teams.find((t) => t.id === board.on_the_clock_team_id)
  if (!board.on_the_clock || !team) {
    return (
      <Card padding="none" className="flex flex-col gap-3 p-5">
        <SectionLabel>On the clock</SectionLabel>
        <p className="text-text-muted text-sm">
          {board.status === 'complete'
            ? 'This draft is complete.'
            : board.picks.length >= (board.slots ?? []).length
              ? board.teams.every((t) => t.max_picks != null)
                ? 'Every team has its picks. Finish the draft when you’re ready.'
                : 'Every slot is filled. Add a round to keep going.'
              : 'Nothing is on the clock.'}
        </p>
      </Card>
    )
  }

  const round = roundOf(board.on_the_clock, board.teams.length)
  // Entries for this board's role only; the group ranks every role in one list.
  const entries = (teamList?.entries ?? [])
    .filter((e) => !board.role_id || e.role_id === board.role_id)
    .sort((a, b) => a.rank - b.rank)
  const available = pool.filter((a) => !takenByApplicationId[a.id])

  return (
    <Card padding="none" className="overflow-hidden">
      {/* The ink band is the page's focal point — from across a room
          it's the only thing that has to be legible. */}
      <div className="bg-ink text-brand-white flex flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-5">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <span className="bg-white/20 px-2 py-0.5 text-xs font-semibold tracking-wide uppercase">
            On the clock
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-xl leading-tight font-semibold">{team.name}</p>
            {team.member_names.length > 0 && (
              <Fact icon={Users} className="text-xs text-white/80">
                {team.member_names.join(', ')}
              </Fact>
            )}
          </div>
          <Stats
            className="border-l border-white/20 pl-4"
            items={[
              { label: 'Round', value: round },
              { label: 'Pick', value: `#${board.on_the_clock}` },
            ]}
          />
        </div>
        {canPick && (
          <SearchableSelect
            options={available.map((a) => ({
              value: a.id,
              label: a.full_name || a.user_nuid,
            }))}
            onValueChange={onPick}
            placeholder="Pick someone else…"
            searchPlaceholder="Search applicants…"
            emptyText="No applicants left."
            className="w-full bg-white sm:w-72"
            ariaLabel="Pick an applicant not on this team's list"
          />
        )}
      </div>

      <div className="flex flex-col gap-3 p-4 sm:p-5">
        {error && <p className="text-destructive text-sm">{error}</p>}
        <SectionLabel as="h3">{team.name}&apos;s list</SectionLabel>
        {teamListLoading ? (
          <LoadingText />
        ) : !teamList ? (
          // Not the same thing as an empty list, and saying so would be a
          // guess about a ranking this viewer isn't allowed to read.
          <p className="text-text-muted text-sm">
            Only this group&apos;s members can see their ranked list.
          </p>
        ) : entries.length === 0 ? (
          <p className="text-text-muted text-sm">
            This group hasn&apos;t ranked anyone
            {board.role_id && ' for this role'}.
          </p>
        ) : (
          <ol className="flex flex-col gap-2">
            {entries.map((entry) => {
              const takenBy = takenByApplicationId[entry.application_id]
              return (
                <li
                  key={entry.id}
                  className={`group flex items-center gap-3 border px-3 py-2.5 ${
                    takenBy
                      ? 'border-gray-100 bg-gray-50/60'
                      : 'border-gray-200 bg-white'
                  }`}
                >
                  <span className="text-text-subtle w-5 shrink-0 text-center text-sm font-semibold">
                    {entry.rank}
                  </span>
                  <Avatar name={entry.full_name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span
                        className={`truncate text-sm font-medium ${
                          takenBy
                            ? 'text-text-subtle line-through'
                            : 'text-text-default'
                        }`}
                      >
                        {entry.full_name}
                      </span>
                      {entry.returner && (
                        <ReturnerBadge
                          kind={entry.returner_kind}
                          sameRole={entry.role_returner}
                        />
                      )}
                    </span>
                    <span className="text-text-subtle block truncate text-xs">
                      {entry.email}
                    </span>
                  </div>
                  {takenBy ? (
                    <span className="flex max-w-[40%] min-w-0 items-center gap-1.5">
                      <Badge size="sm" className="text-text-muted">
                        Drafted
                      </Badge>
                      <span className="text-text-muted truncate text-xs">
                        {takenBy}
                      </span>
                    </span>
                  ) : (
                    canPick && (
                      <Button
                        size="sm"
                        onClick={() => onPick(entry.application_id)}
                        disabled={picking}
                        className="shrink-0"
                      >
                        {picking ? (
                          <Loader2 className="animate-spin" size={13} />
                        ) : (
                          <ArrowRight
                            size={13}
                            className="transition-transform group-hover:translate-x-0.5"
                          />
                        )}
                        Pick
                      </Button>
                    )
                  )}
                </li>
              )
            })}
          </ol>
        )}
      </div>
    </Card>
  )
}
