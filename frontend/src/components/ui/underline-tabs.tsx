import { cn } from '@/lib/utils'

export type UnderlineTab<T extends string> = {
  id: T
  label: React.ReactNode
  count?: number
  suffix?: React.ReactNode
}

export function UnderlineTabs<T extends string>({
  tabs,
  value,
  onChange,
  className,
}: {
  tabs: UnderlineTab<T>[]
  value: T
  onChange: (id: T) => void
  className?: string
}) {
  return (
    <nav role="tablist" className={cn('flex gap-6 overflow-x-auto', className)}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.id === value}
          onClick={() => onChange(tab.id)}
          className={cn(
            '-mb-px flex shrink-0 items-center gap-1.5 border-b-2 py-3 text-sm font-medium transition-colors',
            tab.id === value
              ? 'border-ink text-ink'
              : 'text-text-muted hover:text-ink border-transparent'
          )}
        >
          {tab.label}
          {tab.count !== undefined && (
            <span className="text-text-subtle font-normal tabular-nums">
              {tab.count}
            </span>
          )}
          {tab.suffix}
        </button>
      ))}
    </nav>
  )
}
