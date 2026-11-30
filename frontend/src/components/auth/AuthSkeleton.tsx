import { Skeleton } from '@/components/ui/skeleton'
import { AUTH_BACKDROP, AUTH_CARD } from './AuthShell'

export function AuthSkeleton({ fields = 2 }: { fields?: number }) {
  return (
    <div role="status" aria-label="Loading" className={AUTH_BACKDROP}>
      <div aria-hidden />
      <div className={AUTH_CARD}>
        <div className="flex flex-col gap-6 p-6 sm:p-8">
          <div className="flex flex-col items-center gap-4">
            <Skeleton className="h-7 w-32" />
            <Skeleton className="h-4 w-52" />
          </div>
          <div className="flex flex-col gap-4">
            {Array.from({ length: fields }, (_, i) => (
              <div key={i} className="flex flex-col gap-1.5">
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-10 w-full" />
              </div>
            ))}
            <Skeleton className="mt-2 h-10 w-full" />
          </div>
        </div>
      </div>
    </div>
  )
}
