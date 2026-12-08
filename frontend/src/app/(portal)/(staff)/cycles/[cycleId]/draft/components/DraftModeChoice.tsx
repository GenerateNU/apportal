'use client'

import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { SectionLabel } from '@/components/ui/section-label'

export type DraftMode = 'separate' | 'together'

type Position = { roleId: string; name: string; left?: number }

export function DraftModeChoice({
  positions,
  onChoose,
  opening,
  error,
}: {
  positions: Position[]
  onChoose: (mode: DraftMode) => void
  opening: DraftMode | null
  error?: string
}) {
  const total = positions.reduce((n, p) => n + (p.left ?? 0), 0)

  return (
    <Card padding="none" className="flex flex-col gap-4 p-5">
      <div className="flex flex-col gap-1">
        <SectionLabel>Start the draft</SectionLabel>
        <p className="text-text-muted text-sm">
          You can switch until the first pick.
        </p>
      </div>
      {error && <p className="text-destructive text-sm">{error}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        <Option
          title="Separately"
          description="Each position gets its own board, order, and pool."
          action="Draft separately"
          busy={opening === 'separate'}
          disabled={opening !== null}
          onClick={() => onChoose('separate')}
        >
          <ul className="flex flex-col gap-1 text-sm">
            {positions.map((p) => (
              <li key={p.roleId} className="flex justify-between gap-3">
                <span className="text-ink truncate">{p.name}</span>
                {p.left !== undefined && (
                  <span className="text-text-subtle shrink-0">
                    {p.left} to draft
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Option>
        <Option
          title="Together"
          description={`One board and one pool${total > 0 ? ` of ${total} applicants` : ''}. Each pick shows the applicant's position.`}
          action="Draft together"
          busy={opening === 'together'}
          disabled={opening !== null}
          onClick={() => onChoose('together')}
        />
      </div>
    </Card>
  )
}

function Option({
  title,
  description,
  action,
  busy,
  disabled,
  onClick,
  children,
}: {
  title: string
  description: string
  action: string
  busy: boolean
  disabled: boolean
  onClick: () => void
  children?: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-3 border border-gray-200 p-4">
      <div className="flex flex-col gap-1">
        <p className="text-ink font-medium">{title}</p>
        <p className="text-text-muted text-sm">{description}</p>
      </div>
      {children}
      <div className="mt-auto pt-1">
        <Button variant="outline" onClick={onClick} disabled={disabled}>
          {busy && <Loader2 className="animate-spin" size={14} />}
          {action}
        </Button>
      </div>
    </div>
  )
}
