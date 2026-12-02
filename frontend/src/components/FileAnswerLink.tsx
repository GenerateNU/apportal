'use client'

import { FileText, Loader2 } from 'lucide-react'
import { useAnswerFileUrl } from '@/lib/queries/uploads'
import { cn } from '@/lib/utils'

// Renders a link to view an uploaded PDF answer, fetching a fresh signed
// Storage URL on mount (URLs are short-lived, so they're never persisted or
// reused across renders). Shared by the applicant form, the read-only
// submitted view, and the reviewer-facing table/review pages — anywhere a
// `url`-type question's file answer needs to be viewable.
export function FileAnswerLink({
  applicationId,
  questionId,
  fileName,
  className,
}: {
  applicationId: string
  questionId: string
  fileName?: string | null
  className?: string
}) {
  const { data, isFetching, refetch } = useAnswerFileUrl(
    applicationId,
    questionId,
    true
  )
  const label = (
    <>
      <FileText className="size-4 shrink-0" />
      <span className="truncate">{fileName ?? 'View file'}</span>
    </>
  )
  const classes = cn(
    'text-text-muted inline-flex items-center gap-1 truncate text-sm',
    className
  )

  if (!data?.url) {
    async function openFresh() {
      const tab = window.open('', '_blank')
      const { data: fresh } = await refetch()
      if (fresh?.url && tab) tab.location.href = fresh.url
      else tab?.close()
    }
    return (
      <button
        type="button"
        onClick={() => void openFresh()}
        className={cn(classes, 'hover:text-text-default transition-colors')}
        title={fileName ?? undefined}
      >
        {label}
        {isFetching && <Loader2 className="size-3.5 shrink-0 animate-spin" />}
      </button>
    )
  }

  return (
    <a
      href={data.url}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(classes, 'hover:text-text-default transition-colors')}
      title={fileName ?? undefined}
    >
      {label}
    </a>
  )
}
