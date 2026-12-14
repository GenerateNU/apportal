'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { Calendar } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { TABLE_FRAME } from '@/components/ui/table-styles'
import type { Application, Branch, Cycle } from '@/lib/api/types'
import { useOpenApplicationTemplates } from '@/lib/queries/application-templates'
import { useRoleLookup } from '@/lib/queries/roles'
import { cn, formatDate } from '@/lib/utils'
import { APPLICANT_STATUS } from '../lib/status'
import { closingLabel } from './ApplicationRoleCard'

const CURRENT_STATUSES = new Set(['open', 'draft'])

export function MyApplicationsList({
  applications,
  cycles,
  branches,
}: {
  applications: Application[]
  cycles: Cycle[]
  branches: Branch[]
}) {
  const { current, past } = useMemo(() => {
    const byCycle = new Map(cycles.map((c) => [c.id, c]))
    const sorted = [...applications].sort((a, b) =>
      (b.submitted_at ?? b.updated_at).localeCompare(
        a.submitted_at ?? a.updated_at
      )
    )
    const isCurrent = (a: Application) =>
      CURRENT_STATUSES.has(byCycle.get(a.cycle_id)?.status ?? '')
    return {
      current: sorted.filter(isCurrent),
      past: sorted.filter((a) => !isCurrent(a)),
    }
  }, [applications, cycles])

  if (applications.length === 0) {
    return (
      <EmptyState
        title="No applications yet"
        description="Pick a role on the Open roles tab to start one."
      />
    )
  }

  return (
    <div className="flex flex-col gap-10">
      <ApplicationList
        title="Active applications"
        empty="Nothing in progress right now."
        applications={current}
        cycles={cycles}
        branches={branches}
      />
      {past.length > 0 && (
        <ApplicationList
          title="Past applications"
          empty="No applications from earlier cycles."
          applications={past}
          cycles={cycles}
          branches={branches}
        />
      )}
    </div>
  )
}

function ApplicationList({
  title,
  empty,
  applications,
  cycles,
  branches,
}: {
  title: string
  empty: string
  applications: Application[]
  cycles: Cycle[]
  branches: Branch[]
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-display text-ink text-lg font-bold tracking-tight uppercase">
        {title}
      </h2>
      {applications.length === 0 ? (
        <EmptyState size="sm" title={empty} />
      ) : (
        <ApplicationRows
          applications={applications}
          cycles={cycles}
          branches={branches}
        />
      )}
    </section>
  )
}

const ROW =
  'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 sm:px-5 lg:grid-cols-[minmax(0,2fr)_repeat(5,minmax(0,1fr))]'

function ApplicationRows({
  applications,
  cycles,
  branches,
}: {
  applications: Application[]
  cycles: Cycle[]
  branches: Branch[]
}) {
  const { roleLabel } = useRoleLookup()
  const { data: openTemplates = [] } = useOpenApplicationTemplates()
  const [now] = useState(() => Date.now())
  const closesAt = useMemo(
    () => new Map(openTemplates.map((t) => [t.role_id, t.closes_at])),
    [openTemplates]
  )

  return (
    <div className={TABLE_FRAME}>
      <div
        className={cn(
          ROW,
          'font-display text-text-subtle hidden border-b border-gray-100 py-2 text-[11px] tracking-wider uppercase lg:grid'
        )}
      >
        <span>Position</span>
        <span>Cycle</span>
        <span>Branch</span>
        <span>Deadline</span>
        <span>Last updated</span>
        <span>Status</span>
      </div>
      {applications.map((application) => {
        const cycle = cycles.find((c) => c.id === application.cycle_id)
        const branch = branches.find((b) => b.id === cycle?.branch_id)
        const isDraft = application.stage === 'draft'
        const status = APPLICANT_STATUS[application.stage]
        const deadline = isDraft ? closesAt.get(application.role_id) : undefined
        const closing = deadline ? closingLabel(deadline, now) : null
        const href = isDraft
          ? `/apply/${application.cycle_id}/${application.role_id}?from=mine`
          : `/applicant/applications/${application.id}?from=mine`

        return (
          <Link
            key={application.id}
            href={href}
            className={cn(
              ROW,
              'group border-b border-gray-100 py-3.5 transition-colors last:border-b-0 hover:bg-gray-50'
            )}
          >
            <span className="text-ink truncate font-semibold">
              {roleLabel(application.role_id)}
            </span>
            <span className="text-text-muted truncate text-sm lg:hidden">
              {[cycle?.name, branch?.name].filter(Boolean).join(' · ') || '—'}
            </span>
            <span className="text-text-muted hidden truncate text-sm lg:block">
              {cycle?.name ?? '—'}
            </span>
            <span className="text-text-muted hidden truncate text-sm lg:block">
              {branch?.name ?? '—'}
            </span>
            {closing ? (
              <span
                className={cn(
                  'col-span-2 flex items-center gap-1.5 text-sm lg:col-span-1',
                  closing.soon
                    ? 'font-medium text-amber-700'
                    : 'text-text-muted'
                )}
              >
                <Calendar className="h-3.5 w-3.5 shrink-0" />
                {closing.text}
              </span>
            ) : (
              <span className="text-text-muted hidden text-sm lg:block">—</span>
            )}
            <span className="text-text-subtle col-span-2 text-sm lg:col-span-1">
              <span className="mr-1.5 lg:hidden">
                {application.submitted_at ? 'Submitted' : 'Edited'}
              </span>
              {formatDate(application.submitted_at ?? application.updated_at)}
            </span>
            <span className="col-start-2 row-start-1 lg:col-start-auto lg:row-start-auto">
              {isDraft ? (
                <Badge>In progress</Badge>
              ) : (
                <Badge className={status.className}>{status.label}</Badge>
              )}
            </span>
          </Link>
        )
      })}
    </div>
  )
}
