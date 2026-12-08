'use client'

import { useRouter } from 'next/navigation'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'

export type PositionListColumn = { label: string; width?: string }

export type PositionListRow = {
  id: string
  name: string
  href: string
  cells: React.ReactNode[]
}

export function PositionList({
  columns,
  rows,
}: {
  columns: PositionListColumn[]
  rows: PositionListRow[]
}) {
  const router = useRouter()
  const grid = {
    gridTemplateColumns: [
      'minmax(10rem,1.6fr)',
      ...columns.map((c) => c.width ?? 'minmax(6rem,1fr)'),
    ].join(' '),
  }
  return (
    <Card padding="none" className="overflow-x-auto">
      <div className="min-w-[44rem]">
        <div
          style={grid}
          className="font-display text-text-subtle grid items-center gap-4 border-b border-gray-100 px-5 py-2 text-[11px] tracking-wider uppercase"
        >
          <span>Position</span>
          {columns.map((c) => (
            <span key={c.label}>{c.label}</span>
          ))}
        </div>
        {rows.map((row) => (
          <div
            key={row.id}
            role="link"
            tabIndex={0}
            onClick={() => router.push(row.href)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') router.push(row.href)
            }}
            style={grid}
            className="grid cursor-pointer items-center gap-4 border-b border-gray-100 px-5 py-3.5 text-sm transition-colors last:border-b-0 hover:bg-gray-50"
          >
            <span className="text-ink truncate font-semibold">{row.name}</span>
            {row.cells.map((cell, i) => (
              <span key={columns[i].label} className="text-ink tabular-nums">
                {cell}
              </span>
            ))}
          </div>
        ))}
      </div>
    </Card>
  )
}

export function StopRowClick({ children }: { children: React.ReactNode }) {
  const stop = (e: React.SyntheticEvent) => e.stopPropagation()
  return (
    <span className="inline-flex" onClick={stop} onKeyDown={stop}>
      {children}
    </span>
  )
}

export function AssignmentBadge({
  unassigned,
  short,
}: {
  unassigned: boolean
  short: number
}) {
  if (unassigned) return <Badge>Not assigned yet</Badge>
  if (short > 0)
    return <Badge className="bg-amber-50 text-amber-700">Partly assigned</Badge>
  return <Badge className="bg-green-50 text-green-700">Assigned</Badge>
}
