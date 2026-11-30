import { Card } from '@/components/ui/card'
import { PAGE_SHELL } from '@/components/ui/page-shell'
import { Skeleton } from '@/components/ui/skeleton'

export function FormListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className={PAGE_SHELL}>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-4 w-[32rem] max-w-full" />
      </div>
      <Card padding="none">
        <div className="hidden border-b border-gray-100 px-5 py-3 lg:block">
          <Skeleton className="h-3 w-1/2" />
        </div>
        {Array.from({ length: rows }, (_, i) => (
          <div
            key={i}
            className="flex items-center gap-4 border-b border-gray-100 px-5 py-4 last:border-b-0"
          >
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-5 w-16" />
            <div className="hidden flex-1 gap-2 lg:flex">
              <Skeleton className="h-5 w-20" />
              <Skeleton className="h-5 w-24" />
            </div>
            <Skeleton className="ml-auto h-4 w-10" />
          </div>
        ))}
      </Card>
    </div>
  )
}
