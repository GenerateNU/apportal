'use client'

import type { Question } from '@/lib/api/types'
import type { ApplicationPage } from '@/lib/applicationPages'
import { Check, Lock, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { SectionLabel } from '@/components/ui/section-label'

// A jump-to-question nav shown alongside the form so applicants can see all
// questions at a glance and jump straight to one — across pages, not just
// within the current one.
export function QuestionOutline({
  pages,
  selectedQuestionId,
  unlockedThrough,
  problemIds,
  answeredIds,
  challengeName,
  currentPage,
  onNavigate,
}: {
  pages: ApplicationPage<Question>[]
  selectedQuestionId: string | null
  unlockedThrough: number
  problemIds: Set<string>
  answeredIds: Set<string>
  challengeName?: string
  currentPage: number
  onNavigate: (pageIndex: number, questionId: string) => void
}) {
  let number = 0
  const rows: {
    pageIndex: number
    question: Pick<Question, 'id' | 'question_text'>
    number: number
    isChallenge?: boolean
  }[] = pages.flatMap((page, pageIndex) =>
    page.questions.map((question) => ({
      pageIndex,
      question,
      number: number++,
    }))
  )
  if (challengeName && pages.length > 0) {
    rows.push({
      pageIndex: pages.length,
      question: { id: 'challenge', question_text: challengeName },
      number: number++,
      isChallenge: true,
    })
  }

  if (rows.length === 0) return null

  const sections: { pageIndex: number; title: string; rows: typeof rows }[] = []
  for (const row of rows) {
    const last = sections[sections.length - 1]
    if (last?.pageIndex === row.pageIndex) last.rows.push(row)
    else
      sections.push({
        pageIndex: row.pageIndex,
        title:
          (row.isChallenge ? 'Challenge' : pages[row.pageIndex]?.title) ||
          `Section ${row.pageIndex + 1}`,
        rows: [row],
      })
  }

  return (
    <nav className="flex flex-col gap-1 select-none">
      <SectionLabel as="p" className="mb-3 px-3">
        Questions
      </SectionLabel>
      {sections.map((section) => {
        const open = section.pageIndex === currentPage
        const first = section.rows[0]
        const answered = section.rows.filter((r) =>
          answeredIds.has(r.question.id)
        ).length
        const hasProblem = section.rows.some((r) =>
          problemIds.has(r.question.id)
        )
        const locked = first.number > unlockedThrough
        return (
          <div key={section.pageIndex} className="flex flex-col">
            <button
              type="button"
              disabled={locked}
              onClick={() => onNavigate(section.pageIndex, first.question.id)}
              className={cn(
                'flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-semibold transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent',
                open ? 'text-ink' : 'text-text-secondary'
              )}
            >
              <span className="truncate">{section.title}</span>
              <span
                className={cn(
                  'flex shrink-0 items-center gap-1 font-normal tabular-nums',
                  hasProblem ? 'text-destructive' : 'text-text-subtle'
                )}
              >
                {locked ? (
                  <Lock size={11} />
                ) : answered === section.rows.length ? (
                  <Check size={12} strokeWidth={3} aria-label="Done" />
                ) : (
                  `${answered}/${section.rows.length}`
                )}
              </span>
            </button>
            {open && (
              <div className="mb-2 flex flex-col">
                {section.rows.map((row) => (
                  <button
                    key={row.question.id}
                    type="button"
                    disabled={row.number > unlockedThrough}
                    onClick={() => onNavigate(row.pageIndex, row.question.id)}
                    className={cn(
                      'text-text-secondary hover:text-ink flex w-full items-center gap-2 py-1.5 pr-3 pl-5 text-left text-[13px] transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50',
                      row.question.id === selectedQuestionId &&
                        'text-ink bg-gray-100 font-medium'
                    )}
                  >
                    <span
                      className={cn(
                        'font-display flex h-5 w-5 shrink-0 items-center justify-center text-[10px] font-bold',
                        problemIds.has(row.question.id)
                          ? 'bg-destructive text-white'
                          : row.question.id === selectedQuestionId
                            ? 'bg-ink text-white'
                            : answeredIds.has(row.question.id)
                              ? 'text-ink bg-gray-200'
                              : 'text-text-muted bg-gray-100'
                      )}
                    >
                      {answeredIds.has(row.question.id) &&
                      !problemIds.has(row.question.id) ? (
                        <Check
                          size={11}
                          strokeWidth={3}
                          aria-label="Answered"
                        />
                      ) : row.isChallenge ? (
                        '</>'
                      ) : (
                        row.number + 1
                      )}
                    </span>
                    <span className="flex-1 truncate">
                      {row.question.question_text || 'Untitled question'}
                    </span>
                    {problemIds.has(row.question.id) && (
                      <X
                        size={13}
                        strokeWidth={3}
                        aria-label="Needs fixing"
                        className="text-destructive shrink-0"
                      />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </nav>
  )
}
