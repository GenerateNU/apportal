import { Lock } from 'lucide-react'
import { cn } from '@/lib/utils'

export function LockedNotice({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <p
      className={cn(
        'text-text-muted flex items-center gap-2 border border-gray-200 px-4 py-3 text-sm',
        className
      )}
    >
      <Lock size={14} className="shrink-0" aria-hidden="true" />
      {children}
    </p>
  )
}
