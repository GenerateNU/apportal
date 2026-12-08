'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { Archive, Pencil } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useToast } from '@/components/ui/toast'
import { closeCycle as closeCycleApi } from '@/generated/workflow/workflow'
import { queryKeys } from '@/lib/queries/keys'
import { PageContainer } from '@/components/PageContainer'
import { Button } from '@/components/ui/button'
import { LoadingText } from '@/components/ui/loading-text'
import { PageHeader } from '@/components/ui/page-header'
import { SearchInput } from '@/components/ui/search-input'
import { STATUS_LABEL } from './constants'
import { EmptyState } from '@/components/ui/empty-state'
import type { DecisionRow, DecisionStatus } from '@/lib/api/types'
import { useCycleScope } from '@/hooks/useCycleScope'
import { useDecisionTemplates, useDecisions } from '@/lib/queries/decisions'
import { useIsChief, useStaffAccess } from '@/lib/queries/cycle-staff'
import { DecisionListRow } from './DecisionListRow'
import { NoInterviewCard } from './NoInterviewCard'
import { useCycleRolePicker } from '@/hooks/useRoleSelection'
import { useCycleHref } from '@/hooks/useCycleHref'
import { UnderlineTabs } from '@/components/ui/underline-tabs'
import { SegmentedTabs } from '@/components/ui/segmented-tabs'

type Tab = DecisionStatus | 'no_interview'

const TAB_PRIORITY: Tab[] = ['ready', 'pending', 'no_interview', 'sent']

const SEARCH_FROM = 10

export function DecisionsClient() {
  const toCycle = useCycleHref()
  const scope = useCycleScope(useIsChief() ? 'chief' : 'lead')
  const { cycleId } = scope

  const { role, setRole, roleIds, roleLabel } = useCycleRolePicker(cycleId)
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [closing, setClosing] = useState(false)
  const router = useRouter()
  const { isAdmin } = useStaffAccess()
  const toast = useToast()
  const queryClient = useQueryClient()
  const closeCycle = useMutation({
    mutationFn: () =>
      closeCycleApi(cycleId, undefined, { params: { confirm_override: true } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.cycles.all })
      void queryClient.invalidateQueries({ queryKey: queryKeys.cycleStaff.all })
    },
  })

  const { data: rows = [], isLoading } = useDecisions(cycleId, {
    role_id: role || undefined,
    search: search.trim() || undefined,
  })
  const { data: templates = [] } = useDecisionTemplates(cycleId, role)

  const cycleName = scope.cycle?.name ?? ''

  const interviewed = useMemo(
    () => rows.filter((r) => r.kind === 'rejection_post_interview'),
    [rows]
  )
  const noInterview = rows.filter((r) => r.kind === 'rejection_generic')
  const countOf = (st: DecisionStatus) =>
    interviewed.filter((r) => r.status === st).length
  const [tab, setTab] = useState<Tab | null>(null)
  const tabs = [
    ['pending', STATUS_LABEL.pending, countOf('pending')],
    ['ready', STATUS_LABEL.ready, countOf('ready')],
    ['sent', STATUS_LABEL.sent, countOf('sent')],
    ['no_interview', 'No interview', noInterview.length],
  ] as const
  const has = (t: Tab) => tabs.some(([id, , n]) => id === t && n > 0)
  const activeTab: Tab = tab ?? TAB_PRIORITY.find(has) ?? 'ready'
  const shown = interviewed.filter((r) => r.status === activeTab)
  const sent = rows.filter((r) => r.status === 'sent').length

  return (
    <PageContainer>
      <PageHeader
        title="Feedback"
        subtitle="Rejection letters, ready to copy and send."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link
                href={toCycle(
                  `/cycle/feedback/templates${role ? `?role=${role}` : ''}`
                )}
              >
                <Pencil size={14} />
                Letter templates
              </Link>
            </Button>
            <Button onClick={() => setClosing(true)}>
              <Archive size={14} />
              Close cycle
            </Button>
          </>
        }
      />

      {roleIds.length > 1 && (
        <UnderlineTabs
          className="border-b border-gray-200"
          tabs={roleIds.map((r) => ({ id: r, label: roleLabel(r) }))}
          value={role}
          onChange={setRole}
        />
      )}

      {isLoading ? (
        <LoadingText />
      ) : rows.length === 0 && !search ? (
        <EmptyState title="No one to write to yet" />
      ) : (
        <>
          <SegmentedTabs
            className="self-start"
            tabs={tabs.map(([id, label, count]) => ({ id, label, count }))}
            value={activeTab}
            onChange={setTab}
          />

          {rows.length >= SEARCH_FROM || search ? (
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search name or email"
            />
          ) : null}

          {activeTab !== 'no_interview' ? (
            <section className="flex flex-col gap-3">
              {shown.length === 0 ? (
                <p className="text-text-subtle border border-gray-200 bg-white px-5 py-6 text-center text-sm">
                  {search ? 'No one matches that search.' : 'No one here.'}
                </p>
              ) : (
                <div className="flex flex-col divide-y divide-gray-100 border border-gray-200 bg-white">
                  {shown.map((row) => (
                    <DecisionListRow
                      key={row.application_id}
                      row={row}
                      template={templates.find((t) => t.kind === row.kind)}
                      cycleName={cycleName}
                      cycleId={cycleId}
                      open={openId === row.application_id}
                      onToggle={() =>
                        setOpenId((id) =>
                          id === row.application_id ? null : row.application_id
                        )
                      }
                      onSent={() =>
                        setOpenId(nextToSend(shown, row.application_id))
                      }
                    />
                  ))}
                </div>
              )}
            </section>
          ) : (
            <NoInterviewCard
              rows={noInterview}
              template={templates.find((t) => t.kind === 'rejection_generic')}
              cycleId={cycleId}
              cycleName={cycleName}
              roleName={roleLabel(role)}
            />
          )}
        </>
      )}
      <ConfirmDialog
        open={closing}
        onOpenChange={setClosing}
        title={`Close ${cycleName}?`}
        description={
          rows.length > sent
            ? `${rows.length - sent} letters aren't marked sent yet. The cycle will disappear for everyone, chiefs and leads included.`
            : 'The cycle will disappear for everyone, chiefs and leads included.'
        }
        confirmLabel="Close cycle"
        pending={closeCycle.isPending}
        onConfirm={() =>
          closeCycle.mutate(undefined, {
            onSuccess: () => {
              toast(`${cycleName} closed`, { variant: 'success' })
              router.replace(isAdmin ? '/admin/branches' : '/')
            },
          })
        }
      />
    </PageContainer>
  )
}

function nextToSend(rows: DecisionRow[], justSentId: string) {
  const from = rows.findIndex((r) => r.application_id === justSentId) + 1
  const next =
    rows.slice(from).find((r) => r.status === 'ready') ??
    rows.find((r) => r.status === 'ready' && r.application_id !== justSentId)
  return next?.application_id ?? null
}
