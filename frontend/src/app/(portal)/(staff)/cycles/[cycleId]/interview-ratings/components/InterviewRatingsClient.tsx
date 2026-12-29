'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { EmptyState } from '@/components/ui/empty-state'
import { LoadingText } from '@/components/ui/loading-text'
import { PageHeader } from '@/components/ui/page-header'
import { PAGE_SHELL } from '@/components/ui/page-shell'
import { UnderlineTabs } from '@/components/ui/underline-tabs'
import { useCycleHref } from '@/hooks/useCycleHref'
import { useCycleScope } from '@/hooks/useCycleScope'
import { useInterviewRatings } from '@/lib/queries/interview-board'
import { RatingsByInterviewer } from '../../interviews/components/RatingsByInterviewer'

export function InterviewRatingsClient() {
  const scope = useCycleScope()
  const cycleId = scope.cycleId
  const toCycle = useCycleHref()
  const router = useRouter()
  const { data: rows = [], isLoading } = useInterviewRatings(cycleId)
  const [picked, setPicked] = useState('')
  const roles = scope.roles.roleIds.filter((id) =>
    rows.some((r) => r.roleId === id && r.interviewers.length > 0)
  )
  const selected = roles.includes(picked) ? picked : roles[0]

  return (
    <div className={PAGE_SHELL}>
      <PageHeader
        title="Interview ratings"
        subtitle="How each interviewer rated the applicants they interviewed."
      />
      {isLoading || scope.isLoading ? (
        <LoadingText />
      ) : !selected ? (
        <EmptyState
          title="No interviews yet"
          description="Ratings show up here once interviewers are assigned."
        />
      ) : (
        <>
          {roles.length > 1 && (
            <UnderlineTabs
              className="border-b border-gray-200"
              tabs={roles.map((id) => ({
                id,
                label: scope.roles.roleLabel(id),
              }))}
              value={selected}
              onChange={setPicked}
            />
          )}
          <RatingsByInterviewer
            rows={rows.filter((r) => r.roleId === selected)}
            onOpen={(id) => router.push(toCycle(`/cycle/applicants/${id}`))}
          />
        </>
      )}
    </div>
  )
}
