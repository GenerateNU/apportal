import { MarkdownContent } from '@/components/MarkdownContent'

export function RoleOverview({
  description,
  action,
}: {
  description: string
  action: React.ReactNode
}) {
  return (
    <article className="animate-in fade-in flex flex-col duration-300">
      <MarkdownContent variant="article">{description}</MarkdownContent>
      <div className="sticky bottom-0 z-10 -mx-5 mt-10 -mb-8 flex justify-end border-t border-gray-200 bg-white/95 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:mx-0 sm:-mb-12 sm:px-0 sm:py-4">
        {action}
      </div>
    </article>
  )
}
