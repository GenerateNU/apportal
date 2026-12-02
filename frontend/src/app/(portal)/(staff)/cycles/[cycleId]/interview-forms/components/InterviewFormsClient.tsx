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
import { useCycleHref } from '@/hooks/useCycleHref'
import type { InterviewQuestion, InterviewSection } from '@/lib/api/types'
import { useInterviewForm } from '@/lib/queries/interview-forms'
import { cn } from '@/lib/utils'
import { FormStatusBadge } from '../../components/FormStatusBadge'

const ROW =
  'grid items-center px-5 grid-cols-[minmax(0,1fr)_7rem_minmax(0,1.4fr)_6rem_9rem] gap-4'

export function InterviewFormsClient() {
  const toCycle = useCycleHref()
  const scope = useCycleScope()
  const { data: form, isLoading } = useInterviewForm(scope.cycleId)

  return (
    <div className={PAGE_SHELL}>
      <PageHeader
        title="Interview forms"
        subtitle="Create the form interviewers fill out after each interview. Score questions add up per section, so you can compare candidates by them."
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
          <div className="min-w-[48rem]">
            <div
              className={cn(
                ROW,
                'font-display text-text-subtle grid border-b border-gray-100 py-2 text-[11px] tracking-wider uppercase'
              )}
            >
              <span>Position</span>
              <span>Form</span>
              <span>Sections</span>
              <span className="text-center">Scored</span>
              <span className="text-center">Written answers</span>
            </div>
            {isLoading ? (
              <LoadingText className="px-5 py-4" />
            ) : (
              scope.roles.roleIds.map((roleId) => (
                <PositionInterviewForm
                  key={roleId}
                  cycleId={scope.cycleId}
                  roleId={roleId}
                  roleName={scope.roles.roleLabel(roleId)}
                  sections={(form?.sections ?? []).filter(
                    (s) => s.role_id === roleId
                  )}
                  questions={(form?.questions ?? []).filter(
                    (q) => q.role_id === roleId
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

function PositionInterviewForm({
  cycleId,
  roleId,
  roleName,
  sections,
  questions,
}: {
  cycleId: string
  roleId: string
  roleName: string
  sections: InterviewSection[]
  questions: InterviewQuestion[]
}) {
  const router = useRouter()
  const written = questions.length > 0
  const scored = questions.filter(
    (q) => q.question_type === 'score' && q.ranked
  ).length
  const openEnded = questions.filter((q) => q.question_type !== 'score').length
  const href = `/admin/applications/${cycleId}/${roleId}/builder?from=interview-forms&tab=interview`
  const sectionNames = [...sections]
    .sort((a, b) => a.display_order - b.display_order)
    .map((s) => s.name)
    .join(', ')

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
          'truncate text-sm',
          sectionNames ? 'text-text-muted' : 'text-text-subtle'
        )}
      >
        <span className="text-text-subtle mr-1.5 hidden">Sections</span>
        {sectionNames || '—'}
      </span>

      <span
        className={cn(
          'text-center text-sm tabular-nums',
          written ? 'text-ink' : 'text-text-subtle'
        )}
      >
        <span className="text-text-subtle mr-1.5 hidden">Scored</span>
        {written ? scored : '—'}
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
    </div>
  )
}
