import { Skeleton } from '@/components/ui/skeleton'

function QuestionCardSkeleton() {
  return (
    <div className="border border-gray-200 bg-white">
      <div className="flex items-start gap-3 px-4 py-4 sm:px-6 sm:py-5">
        <Skeleton className="mt-1 h-5 w-5" />
        <div className="flex flex-1 flex-col gap-4">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-2/3" />
          <div className="flex items-center gap-3">
            <Skeleton className="h-4 w-10" />
            <Skeleton className="h-8 w-24" />
            <Skeleton className="h-4 w-32" />
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between border-t border-gray-100 px-4 py-4 sm:px-6">
        <Skeleton className="h-5 w-28" />
        <div className="flex items-center gap-4">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-5 w-5" />
        </div>
      </div>
    </div>
  )
}

export function FormBuilderSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="flex h-full flex-col">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-gray-100 p-4 sm:px-8 sm:pt-8 sm:pb-6">
        <div className="flex flex-col gap-3">
          <Skeleton className="h-3 w-56" />
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-9 w-40" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-28" />
          <Skeleton className="hidden h-9 w-52 sm:block" />
          <Skeleton className="h-9 w-28" />
        </div>
      </div>
      <div className="grid flex-1 grid-cols-1 lg:grid-cols-[280px_1fr]">
        <aside className="hidden flex-col border-r border-gray-100 bg-white lg:flex">
          <div className="flex flex-col gap-5 p-4 pt-6">
            <Skeleton className="h-3 w-24" />
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="flex items-center gap-3">
                <Skeleton className="h-5 w-5" />
                <Skeleton className="h-4 w-28" />
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-5 border-t border-gray-100 p-4 pt-6">
            <Skeleton className="h-3 w-20" />
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="flex items-center gap-3">
                <Skeleton className="h-3 w-3" />
                <Skeleton className="h-4 w-4" />
                <Skeleton className="h-3.5 w-28" />
              </div>
            ))}
          </div>
        </aside>
        <div className="bg-gray-50 p-4 sm:p-6 lg:p-10">
          <div className="mx-auto flex max-w-2xl flex-col gap-4">
            <div className="border border-gray-200 bg-white px-5 py-4">
              <Skeleton className="h-4 w-3/4" />
            </div>
            {Array.from({ length: 3 }, (_, i) => (
              <QuestionCardSkeleton key={i} />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
