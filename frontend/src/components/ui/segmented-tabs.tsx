import { cn } from '@/lib/utils'

export type SegmentedTab<T extends string> = {
  id: T
  label: React.ReactNode
  count?: number
}

export function SegmentedTabs<T extends string>({
  tabs,
  value,
  onChange,
  className,
  disabled = false,
}: {
  tabs: SegmentedTab<T>[]
  value: T
  onChange: (id: T) => void
  className?: string
  disabled?: boolean
}) {
  return (
    <div
      role="tablist"
      className={cn(
        'inline-flex shrink-0 border border-gray-300 bg-white',
        className
      )}
    >
      {tabs.map((tab) => {
        const active = tab.id === value
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={disabled}
            onClick={() => onChange(tab.id)}
            className={cn(
              'flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors not-last:border-r not-last:border-gray-300 disabled:cursor-not-allowed disabled:opacity-60',
              active ? 'bg-ink text-white' : 'text-ink hover:bg-gray-100'
            )}
          >
            {tab.label}
            {tab.count !== undefined && (
              <span
                className={cn(
                  'font-normal tabular-nums',
                  active ? 'text-white/70' : 'text-text-subtle'
                )}
              >
                {tab.count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
