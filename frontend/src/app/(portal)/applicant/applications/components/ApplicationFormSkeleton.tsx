import { Skeleton } from '@/components/ui/skeleton'
import { ApplicantPage } from './ApplicantPage'

function QuestionSkeleton({ long }: { long?: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <Skeleton className="h-6 w-6 shrink-0" />
        <Skeleton className="h-5 w-2/3" />
      </div>
      <div className="sm:pl-9">
        <Skeleton className={long ? 'h-36 w-full' : 'h-11 w-full'} />
      </div>
    </div>
  )
}

export function ApplicationFormSkeleton() {
  return (
    <div role="status" aria-label="Loading">
      <ApplicantPage>
        <div className="mb-6 flex flex-col gap-3">
          <Skeleton className="h-3 w-48" />
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Skeleton className="h-9 w-80 max-w-full" />
            <Skeleton className="h-4 w-20" />
          </div>
        </div>
        <div className="mb-8 flex flex-col gap-2 border border-gray-200 bg-gray-50 px-5 py-4">
          <Skeleton className="h-3 w-24 bg-gray-200" />
          <Skeleton className="h-4 w-3/4 bg-gray-200" />
        </div>
        <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-[280px_1fr]">
          <aside className="hidden flex-col gap-4 lg:flex">
            {[0, 1, 2].map((p) => (
              <div key={p} className="flex flex-col gap-2.5">
                <Skeleton className="h-3 w-24" />
                {Array.from({ length: 3 }, (_, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <Skeleton className="h-3 w-3" />
                    <Skeleton className="h-3.5 w-40" />
                  </div>
                ))}
              </div>
            ))}
          </aside>
          <div className="flex min-w-0 flex-col gap-8">
            <Skeleton className="h-6 w-36" />
            <QuestionSkeleton />
            <QuestionSkeleton />
            <QuestionSkeleton long />
            <div className="mt-2 flex justify-end gap-3 border-t border-gray-200 pt-4">
              <Skeleton className="h-9 w-24" />
              <Skeleton className="h-9 w-24" />
            </div>
          </div>
        </div>
      </ApplicantPage>
    </div>
  )
}
