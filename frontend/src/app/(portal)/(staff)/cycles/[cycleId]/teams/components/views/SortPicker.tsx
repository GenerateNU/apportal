'use client'

import { ArrowDownWideNarrow, ArrowUpNarrowWide, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatSort, parseSort } from '@/lib/candidate-views/config'
import type { FieldOption } from '@/lib/candidate-views/fields'
import { FieldSelect } from './FieldSelect'

export function SortPicker({
  catalog,
  value,
  onChange,
}: {
  catalog: FieldOption[]
  value: string | undefined
  onChange: (sort: string | undefined) => void
}) {
  const sort = parseSort(value)
  const Icon = sort?.desc ? ArrowDownWideNarrow : ArrowUpNarrowWide
  return (
    <div className="flex flex-wrap items-center gap-2">
      <FieldSelect
        label="Sort by"
        options={catalog}
        value={sort?.key}
        placeholder="Default order"
        onChange={(key) => onChange(formatSort(key, sort?.desc ?? true))}
      />
      {sort && (
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9"
            onClick={() => onChange(formatSort(sort.key, !sort.desc))}
          >
            <Icon size={14} aria-hidden />
            {sort.desc ? 'Highest first' : 'Lowest first'}
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Clear sort"
            onClick={() => onChange(undefined)}
          >
            <X size={14} />
          </Button>
        </>
      )}
    </div>
  )
}
