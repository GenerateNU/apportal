'use client'

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  ChevronLeft,
  ChevronRight,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react'
import { CandidateTags } from '@/components/CandidateTags'
import { ReturnerBadge } from '@/components/ReturnerBadge'
import { Tooltip } from '@/components/Tooltip'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { LoadingText } from '@/components/ui/loading-text'
import type { ApplicationSummary, InterviewRating } from '@/lib/api/types'
import { useApplicant } from '@/lib/queries/applicants'
import { useApplication } from '@/lib/queries/applications'
import {
  ApplicantOverview,
  type OverviewSection,
} from '@/app/(portal)/(staff)/cycles/[cycleId]/applicants/components/ApplicantOverview'
import { UnderlineTabs } from '@/components/ui/underline-tabs'
import { RatingChip } from './LeadTeamTab'

export function ApplicantModal({
  applicationId,
  ids,
  name,
  returner,
  returnerKind,
  pool,
  rating,
  rank,
  locked,
  pending,
  onNavigate,
  onClose,
  onAdd,
  onRemove,
  listSlot,
}: {
  applicationId: string
  ids: string[]
  name: string
  returner: boolean
  returnerKind?: string | null
  pool: ApplicationSummary[]
  rating?: InterviewRating
  rank?: number
  locked: boolean
  pending: boolean
  onNavigate: (applicationId: string) => void
  onClose: () => void
  onAdd: () => void
  onRemove: () => void
  listSlot?: ReactNode
}) {
  const pooled = pool.find((a) => a.id === applicationId)
  const { data: fetched } = useApplication(pooled ? '' : applicationId)
  const app = pooled ?? fetched
  const { data: applicant } = useApplicant(app?.user_nuid ?? '')
  const [tab, setTab] = useState<OverviewSection>('interview')
  const scrollRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [applicationId, tab])
  const index = ids.indexOf(applicationId)
  const step = (d: 1 | -1) => {
    if (index === -1 || ids.length < 2) return
    onNavigate(ids[(index + d + ids.length) % ids.length])
  }

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null
    if (t?.closest('input, textarea, select, [contenteditable="true"]')) return
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key.toLowerCase() === 'a' && !locked && !pending) {
      if (rank === undefined) onAdd()
      else onRemove()
    } else if (e.key === 'ArrowRight') step(1)
    else if (e.key === 'ArrowLeft') step(-1)
  })
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        ref={scrollRef}
        showCloseButton={false}
        className="flex h-[calc(100dvh-4rem)] flex-col gap-0 overflow-y-auto bg-gray-50 p-0 sm:max-w-[min(80rem,calc(100vw-4rem))]"
      >
        <header className="sticky top-0 z-10 border-b border-gray-200 bg-white px-6 pt-4">
          <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <DialogTitle className="font-display text-ink text-2xl font-bold tracking-tight">
                  {name}
                </DialogTitle>
                {returner && <ReturnerBadge kind={returnerKind} />}
                <RatingChip rating={rating} />
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                {applicant?.email && (
                  <span className="text-text-muted text-sm">
                    {applicant.email}
                  </span>
                )}
                {app && (
                  <CandidateTags
                    applicationId={app.id}
                    cycleId={app.cycle_id}
                    tagIds={app.tag_ids}
                  />
                )}
              </div>
            </div>
            <div className="flex items-center gap-1">
              {rank !== undefined ? (
                locked ? (
                  <Tooltip label={`#${rank} on our list`} side="bottom">
                    <span className="flex h-8 items-center gap-1 rounded-md bg-green-50 px-2 text-xs font-medium text-green-700 tabular-nums">
                      <UserCheck size={15} />#{rank}
                    </span>
                  </Tooltip>
                ) : (
                  <Tooltip
                    label={`#${rank} on our list. Click to remove (A)`}
                    side="bottom"
                  >
                    <button
                      type="button"
                      disabled={pending}
                      onClick={onRemove}
                      aria-label={`On our list at #${rank}. Remove`}
                      className="group/rm flex h-8 items-center gap-1 rounded-md bg-green-50 px-2 text-xs font-medium text-green-700 tabular-nums transition-colors hover:bg-red-50 hover:text-red-700 focus-visible:bg-red-50 focus-visible:text-red-700 disabled:opacity-50"
                    >
                      <UserCheck
                        size={15}
                        className="group-hover/rm:hidden group-focus-visible/rm:hidden"
                      />
                      <UserMinus
                        size={15}
                        className="hidden group-hover/rm:block group-focus-visible/rm:block"
                      />
                      #{rank}
                    </button>
                  </Tooltip>
                )
              ) : (
                !locked && (
                  <Tooltip label="Add to our list (A)" side="bottom">
                    <button
                      type="button"
                      disabled={pending}
                      onClick={onAdd}
                      aria-label="Add to our list"
                      className="text-text-muted hover:text-ink flex size-8 items-center justify-center rounded-md transition-colors hover:bg-gray-100 disabled:opacity-50"
                    >
                      <UserPlus size={15} />
                    </button>
                  </Tooltip>
                )
              )}
              {listSlot}
              <span className="mx-1 h-5 w-px bg-gray-200" aria-hidden />
              <div className="flex items-center">
                {ids.length > 1 && (
                  <div className="text-text-muted flex items-center">
                    <button
                      type="button"
                      aria-label="Previous applicant"
                      title="Previous (←)"
                      onClick={() => step(-1)}
                      className="hover:text-ink flex size-8 items-center justify-center rounded-md transition-colors hover:bg-gray-100"
                    >
                      <ChevronLeft size={15} />
                    </button>
                    <span className="min-w-10 text-center text-xs tabular-nums">
                      <span className="text-ink">{index + 1}</span>/{ids.length}
                    </span>
                    <button
                      type="button"
                      aria-label="Next applicant"
                      title="Next (→)"
                      onClick={() => step(1)}
                      className="hover:text-ink flex size-8 items-center justify-center rounded-md transition-colors hover:bg-gray-100"
                    >
                      <ChevronRight size={15} />
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  aria-label="Close"
                  onClick={onClose}
                  className="text-text-muted hover:text-ink flex size-8 items-center justify-center rounded-md transition-colors hover:bg-gray-100"
                >
                  <X size={18} />
                </button>
              </div>
            </div>
          </div>
          <UnderlineTabs
            className="mt-2"
            tabs={[
              { id: 'interview', label: 'Interview' },
              { id: 'application', label: 'Application' },
              { id: 'reviews', label: 'Reviews' },
              { id: 'comments', label: 'Comments' },
              { id: 'notes', label: 'Notes' },
            ]}
            value={tab}
            onChange={setTab}
          />
        </header>

        <div className="px-6 py-5">
          <div className="min-w-0">
            {app ? (
              <ApplicantOverview
                key={app.id}
                applicationId={app.id}
                cycleId={app.cycle_id}
                role={app.role_id}
                applicantNuid={app.user_nuid}
                stage={app.stage}
                hideHeader
                section={tab}
              />
            ) : (
              <LoadingText />
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
