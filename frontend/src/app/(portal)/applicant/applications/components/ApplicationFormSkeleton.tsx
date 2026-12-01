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
        <div className="mx-auto flex w-full max-w-3xl flex-col">
          <div className="mb-6 flex flex-col gap-3">
            <Skeleton className="h-3 w-48" />
            <Skeleton className="h-9 w-80 max-w-full" />
          </div>
          <Skeleton className="mb-8 h-8 w-64" />
          <div className="flex flex-col gap-8">
            <Skeleton className="h-6 w-36" />
            <QuestionSkeleton />
            <QuestionSkeleton />
            <QuestionSkeleton long />
            <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-t border-gray-200 pt-4">
              <Skeleton className="h-6 w-16" />
              <div className="flex gap-2">
                <Skeleton className="h-2 w-5 rounded-full" />
                {Array.from({ length: 4 }, (_, i) => (
                  <Skeleton key={i} className="h-2 w-2 rounded-full" />
                ))}
              </div>
              <Skeleton className="h-9 w-24 justify-self-end" />
            </div>
          </div>
        </div>
      </ApplicantPage>
    </div>
  )
}
