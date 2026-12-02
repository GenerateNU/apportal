'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { PAGE_SHELL } from '@/components/ui/page-shell'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { LoadingText } from '@/components/ui/loading-text'
import { PageHeader } from '@/components/ui/page-header'
import { useCycleScope } from '@/hooks/useCycleScope'
import type { ReviewQuestion } from '@/lib/api/types'
import { useReviewQuestions } from '@/lib/queries/review-questions'
import { cn } from '@/lib/utils'
import { FormStatusBadge } from '../../components/FormStatusBadge'
import { useCycleHref } from '@/hooks/useCycleHref'

const ROW =
  'grid items-center px-5 grid-cols-[minmax(0,1fr)_7rem_6rem_9rem_minmax(0,1fr)] gap-4'

export function ReviewFormsClient() {
  const toCycle = useCycleHref()
  const scope = useCycleScope()
  const { data: reviewQuestions = [], isLoading } = useReviewQuestions(
    scope.cycleId
  )

  return (
    <div className={PAGE_SHELL}>
      <PageHeader
        title="Review forms"
        subtitle="Create the form reviewers use to score each position's applicants. Finish it before reviews start."
      />
      {!scope.cycleId ? (
        scope.isLoading ? (
          <LoadingText />
        ) : (
          <EmptyState title="You're not a chief on any cycle yet" />
        )
      ) : scope.roles.isLoading ? (
        <LoadingText />
      ) : scope.roles.roleIds.length === 0 ? (
        <EmptyState
          title="Add a position first"
          action={
            <Button variant="outline" asChild>
              <Link href={toCycle('/cycle/process')}>Openings & process</Link>
            </Button>
          }
        />
      ) : (
        <Card padding="none" className="overflow-x-auto">
          <div className="min-w-[46rem]">
            <div
              className={cn(
                ROW,
                'font-display text-text-subtle grid border-b border-gray-100 py-2 text-[11px] tracking-wider uppercase'
              )}
            >
              <span>Position</span>
              <span>Form</span>
              <span className="text-center">Scored</span>
              <span className="text-center">Written answers</span>
              <span>Counts toward ranking</span>
            </div>
            {isLoading ? (
              <LoadingText className="px-5 py-4" />
            ) : (
              scope.roles.roleIds.map((roleId) => (
                <PositionReviewForm
                  key={roleId}
                  cycleId={scope.cycleId}
                  roleId={roleId}
                  roleName={scope.roles.roleLabel(roleId)}
                  questions={reviewQuestions.filter(
                    (q) => q.role_id === null || q.role_id === roleId
                  )}
                />
              ))
            )}
          </div>
        </Card>
      )}
    </div>
  )
}

function PositionReviewForm({
  cycleId,
  roleId,
  roleName,
  questions,
}: {
  cycleId: string
  roleId: string
  roleName: string
  questions: ReviewQuestion[]
}) {
  const router = useRouter()
  const written = questions.length > 0
  const scored = questions.filter((q) => q.question_type === 'score')
  const ranked = scored.filter((q) => q.ranked).length
  const openEnded = questions.length - scored.length
  const href = `/admin/applications/${cycleId}/${roleId}/builder?from=review-forms&tab=review`

  return (
    <div
      role="link"
      tabIndex={0}
      onClick={() => router.push(href)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') router.push(href)
      }}
      className={cn(
        ROW,
        'cursor-pointer border-b border-gray-100 py-3 transition-colors last:border-b-0 hover:bg-gray-50'
      )}
    >
      <span className="text-ink truncate font-semibold">{roleName}</span>

      <span>
        <FormStatusBadge written={written} />
      </span>

      <span
        className={cn(
          'text-center text-sm tabular-nums',
          written ? 'text-ink' : 'text-text-subtle'
        )}
      >
        <span className="text-text-subtle mr-1.5 hidden">Scored</span>
        {written ? scored.length : '—'}
      </span>

      <span
        className={cn(
          'text-center text-sm tabular-nums',
          written ? 'text-ink' : 'text-text-subtle'
        )}
      >
        <span className="text-text-subtle mr-1.5 hidden">Written answers</span>
        {written ? openEnded : '—'}
      </span>

      <span
        className={cn(
          'text-sm',
          !written
            ? 'text-text-subtle'
            : ranked > 0
              ? 'text-text-muted'
              : 'text-amber-600'
        )}
      >
        <span className="text-text-subtle mr-1.5 hidden">
          Counts toward ranking
        </span>
        {!written
          ? '—'
          : ranked > 0
            ? `${ranked} of ${scored.length} scored`
            : 'None'}
      </span>
    </div>
  )
}
