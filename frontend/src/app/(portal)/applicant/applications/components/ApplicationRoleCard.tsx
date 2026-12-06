'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, Calendar, FileQuestion } from 'lucide-react'
import type { Application, ApplicationTemplate, Cycle } from '@/lib/api/types'
import { cn, formatDate } from '@/lib/utils'
import { useRoleLookup } from '@/lib/queries/roles'
import { APPLICANT_STATUS } from '../lib/status'
import { Badge } from '@/components/ui/badge'

const DAY_MS = 24 * 60 * 60 * 1000

function closingLabel(closesAt: string, now: number) {
  const days = Math.ceil((new Date(closesAt).getTime() - now) / DAY_MS)
  if (days < 0) return { text: `Closed ${formatDate(closesAt)}`, soon: false }
  if (days === 0) return { text: 'Closes today', soon: true }
  if (days === 1) return { text: 'Closes tomorrow', soon: true }
  if (days <= 3) return { text: `Closes in ${days} days`, soon: true }
  return { text: `Closes ${formatDate(closesAt)}`, soon: false }
}

export function ApplicationRoleCard({
  cycle,
  template,
  application,
}: {
  cycle: Cycle
  template: ApplicationTemplate
  application?: Application
}) {
  const router = useRouter()
  const { roleLabel } = useRoleLookup()
  const [now] = useState(() => Date.now())
  const role = template.role_id
  const isDraft = application?.stage === 'draft'
  const status =
    application && !isDraft ? APPLICANT_STATUS[application.stage] : null
  const closing = template.closes_at
    ? closingLabel(template.closes_at, now)
    : null
  const action = isDraft ? 'Continue' : application ? 'View' : 'Apply'

  const handleClick = () => {
    router.push(
      application && !isDraft
        ? `/applicant/applications/${application.id}`
        : `/apply/${cycle.id}/${role}`
    )
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className="group hover:border-ink flex min-w-0 flex-col gap-4 border border-gray-200 bg-white p-4 text-left transition-colors sm:p-5"
    >
      <div className="flex w-full items-start justify-between gap-3">
        <h4 className="text-ink line-clamp-2 min-w-0 text-base font-semibold sm:truncate">
          {roleLabel(role) || template.title}
        </h4>
        {status ? (
          <Badge className={cn('shrink-0', status.className)}>
            {status.label}
          </Badge>
        ) : isDraft ? (
          <Badge className="shrink-0">In progress</Badge>
        ) : null}
      </div>

      <div className="flex w-full items-center justify-between gap-3 border-t border-gray-100 pt-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span
            className={cn(
              'flex items-center gap-1.5',
              closing?.soon ? 'font-medium text-amber-700' : 'text-text-muted'
            )}
          >
            <Calendar className="h-3.5 w-3.5" />
            {closing?.text ?? 'Rolling deadline'}
          </span>
          {template.question_count ? (
            <span className="text-text-muted flex items-center gap-1.5">
              <FileQuestion className="h-3.5 w-3.5" />
              {template.question_count}{' '}
              {template.question_count === 1 ? 'question' : 'questions'}
            </span>
          ) : null}
        </div>
        <span
          className={cn(
            'flex items-center gap-1 text-sm font-medium transition-colors',
            isDraft || !application
              ? 'text-ink'
              : 'text-text-muted group-hover:text-ink'
          )}
        >
          {action}
          <ArrowRight
            size={14}
            className="transition-transform group-hover:translate-x-1"
          />
        </span>
      </div>
    </button>
  )
}
