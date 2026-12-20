import { GraduationCap } from 'lucide-react'
import { Tooltip } from '@/components/Tooltip'
import type { AnswerTag } from '@/generated/model'

export function AnswerTags({
  tags,
  className = '',
}: {
  tags: AnswerTag[] | undefined
  className?: string
}) {
  if (!tags?.length) return null
  return (
    <span className={`inline-flex flex-wrap items-center gap-1 ${className}`}>
      {tags.map((t) => (
        <Tooltip key={t.question_id} label={t.question}>
          <span className="text-text-subtle inline-flex max-w-40 items-center gap-1 truncate rounded-md bg-gray-100 px-1.5 py-0.5 text-[11px] font-medium">
            {/grad/i.test(t.question) && (
              <GraduationCap className="h-3 w-3 shrink-0" />
            )}
            <span className="truncate">{t.value}</span>
          </span>
        </Tooltip>
      ))}
    </span>
  )
}
