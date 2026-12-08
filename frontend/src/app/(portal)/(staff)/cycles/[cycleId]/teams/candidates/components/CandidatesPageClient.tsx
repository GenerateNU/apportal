'use client'

import { useState } from 'react'
import { Breadcrumbs } from '@/components/ui/breadcrumbs'
import { EmptyState } from '@/components/ui/empty-state'
import { PageHeader } from '@/components/ui/page-header'
import { useCycleScope } from '@/hooks/useCycleScope'
import { useCycleRoles } from '@/lib/queries/roles'
import { CandidateExplorer } from '../../components/CandidateExplorer'
import { useMyTeamListAction } from '../../components/AddToMyList'
import { useCycleHref } from '@/hooks/useCycleHref'
import { UnderlineTabs } from '@/components/ui/underline-tabs'

export function CandidatesPageClient() {
  const toCycle = useCycleHref()
  const { cycleId } = useCycleScope('chief')
  const { roleIds, roleLabel } = useCycleRoles(cycleId)
  const [role, setRole] = useState('')
  const activeRole = roleIds.includes(role) ? role : roleIds[0]
  const listAction = useMyTeamListAction(cycleId, activeRole ?? '')

  return (
    <>
      <PageHeader
        back={
          <Breadcrumbs
            items={[
              {
                label: 'Teams & preference lists',
                href: toCycle('/cycle/teams'),
              },
              { label: 'Compare candidates' },
            ]}
          />
        }
        title="Compare candidates"
        subtitle="Everyone still in the running, and which teams want them."
      />
      {roleIds.length > 1 && (
        <UnderlineTabs
          className="border-b border-gray-200"
          tabs={roleIds.map((r) => ({ id: r, label: roleLabel(r) }))}
          value={activeRole}
          onChange={setRole}
        />
      )}
      {!cycleId ? (
        <EmptyState title="No cycles yet" />
      ) : (
        activeRole && (
          <CandidateExplorer
            cycleId={cycleId}
            roleId={activeRole}
            listAction={listAction}
            fullPageHref={(applicationId) =>
              toCycle(`/cycle/teams/candidates/${applicationId}`)
            }
            filterable={false}
          />
        )
      )}
    </>
  )
}
