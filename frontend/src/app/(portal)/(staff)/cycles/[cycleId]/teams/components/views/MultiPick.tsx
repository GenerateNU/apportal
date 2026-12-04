'use client'

import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export interface PickOption {
  value: string
  label: string
}

// A dropdown of checkboxes; the trigger lists what's picked.
export function MultiPick({
  options,
  value,
  onChange,
  label,
  defaultOpen = false,
}: {
  options: PickOption[]
  value: string[]
  onChange: (next: string[]) => void
  label: string
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  const picked = options.filter((o) => value.includes(o.value))
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className={cn(
            'flex h-8 max-w-72 min-w-36 items-center gap-2 border bg-white px-2.5 text-left text-sm',
            picked.length === 0 ? 'border-gray-300' : 'border-gray-200'
          )}
        >
          <span
            className={cn(
              'min-w-0 flex-1 truncate',
              picked.length === 0 && 'text-text-subtle'
            )}
          >
            {picked.length === 0
              ? 'Pick values…'
              : picked.map((o) => o.label).join(', ')}
          </span>
          <ChevronDown
            size={14}
            className="text-text-subtle shrink-0"
            aria-hidden
          />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-1">
        {options.length === 0 ? (
          <p className="text-text-muted px-2 py-1.5 text-sm">No options</p>
        ) : (
          <div className="max-h-64 overflow-y-auto">
            {options.map((o) => (
              <label
                key={o.value}
                className="flex cursor-pointer items-center gap-2 px-2 py-1.5 text-sm hover:bg-gray-50"
              >
                <Checkbox
                  checked={value.includes(o.value)}
                  onCheckedChange={(on) =>
                    onChange(
                      on
                        ? [...value, o.value]
                        : value.filter((v) => v !== o.value)
                    )
                  }
                />
                <span className="truncate">{o.label}</span>
              </label>
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
