'use client'

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { FieldOption } from '@/lib/candidate-views/fields'
import { cn } from '@/lib/utils'

const GROUPS: FieldOption['group'][] = [
  'Interview',
  'Application',
  'Applicant',
  'Teams',
]

// A field picker grouped by where the value comes from.
export function FieldSelect({
  options,
  value,
  onChange,
  placeholder = 'Pick a field',
  label,
  className,
}: {
  options: FieldOption[]
  value: string | undefined
  onChange: (key: string) => void
  placeholder?: string
  label: string
  className?: string
}) {
  return (
    <Select value={value ?? ''} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className={cn('h-9 w-60', className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {GROUPS.map((g) => {
          const items = options.filter((o) => o.group === g)
          if (items.length === 0) return null
          return (
            <SelectGroup key={g}>
              <SelectLabel>{g}</SelectLabel>
              {items.map((o) => (
                <SelectItem key={o.key} value={o.key}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectGroup>
          )
        })}
      </SelectContent>
    </Select>
  )
}
