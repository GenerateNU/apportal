'use client'

import { useState } from 'react'
import { ArrowLeft, ArrowRight, Paperclip } from 'lucide-react'
import { MarkdownContent } from '@/components/MarkdownContent'
import { ScoreScale } from '@/components/ui/score-scale'
import { Card } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { groupQuestionsIntoPages } from '@/lib/applicationPages'
import type { QuestionCardQuestion } from './QuestionCard'
import { useRoleLookup } from '@/lib/queries/roles'

function PreviewScore({
  label,
  min,
  max,
}: {
  label: string
  min: number
  max: number
}) {
  const [value, setValue] = useState<number>()
  return (
    <ScoreScale
      label={label}
      min={min}
      max={max}
      value={value}
      onChange={setValue}
    />
  )
}

function PreviewField({ question }: { question: QuestionCardQuestion }) {
  const options = question.options ?? []

  return (
    <div className="flex flex-col gap-2">
      <label className="text-text-secondary text-base font-medium">
        {question.question_text || 'Untitled question'}
        {question.is_required && <span className="text-red-500"> *</span>}
      </label>

      {question.description && (
        <MarkdownContent className="text-text-muted -mt-1 text-sm">
          {question.description}
        </MarkdownContent>
      )}

      {question.question_type === 'short_answer' && (
        <input
          placeholder="Your answer"
          className="text-text-default focus:border-ink focus:ring-ink rounded-md border border-gray-300 px-4 py-2.5 text-base outline-none focus:ring-1"
        />
      )}

      {question.question_type === 'url' && (
        <div className="flex flex-col gap-2">
          <input
            placeholder="https://example.com"
            className="text-text-default focus:border-ink focus:ring-ink rounded-md border border-gray-300 px-4 py-2.5 text-base outline-none focus:ring-1"
          />
          <button
            type="button"
            disabled
            className="text-text-secondary inline-flex w-fit items-center gap-1.5 rounded-md border border-gray-200 px-2.5 py-1.5 text-sm"
          >
            <Paperclip className="h-3.5 w-3.5" />
            Upload a PDF instead
          </button>
        </div>
      )}

      {question.question_type === 'long_answer' && (
        <textarea
          placeholder="Your answer"
          rows={3}
          className="text-text-default focus:border-ink focus:ring-ink rounded-md border border-gray-300 px-4 py-2.5 text-base outline-none focus:ring-1"
        />
      )}

      {question.question_type === 'multiple_choice' && (
        <div className="flex flex-col gap-2">
          {options.map((option, index) => (
            <label
              key={index}
              className="text-text-secondary flex items-center gap-2.5 text-base"
            >
              <input
                type="radio"
                name={question.id}
                className="accent-ink h-4 w-4"
              />
              {option}
            </label>
          ))}
        </div>
      )}

      {question.question_type === 'dropdown' && (
        <Select defaultValue="">
          <SelectTrigger
            aria-label={question.question_text || 'Untitled question'}
          >
            <SelectValue placeholder="Select an option" />
          </SelectTrigger>
          <SelectContent>
            {options.map((option, index) => (
              <SelectItem key={index} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      {question.question_type === 'checkbox' && (
        <div className="flex flex-col gap-2">
          {options.map((option, index) => (
            <label
              key={index}
              className="text-text-secondary flex items-center gap-2.5 text-base"
            >
              <input type="checkbox" className="accent-ink h-4 w-4" />
              {option}
            </label>
          ))}
        </div>
      )}

      {question.question_type === 'score' && (
        <PreviewScore
          label={question.question_text || 'Untitled question'}
          min={question.score_min ?? 1}
          max={question.score_max ?? 5}
        />
      )}
    </div>
  )
}

export function LivePreview({
  kind = 'application',
  cycleName,
  role,
  questions,
  description,
  instructions,
}: {
  // Review rubrics have no page breaks and no whole-form description/
  // instructions text (only per-question description, rendered above) — so
  // "review" skips pagination and those two blocks entirely.
  kind?: 'application' | 'review'
  cycleName: string
  role: string
  questions: QuestionCardQuestion[]
  description?: string
  instructions?: string
}) {
  const { roleLabel } = useRoleLookup()
  const pages =
    kind === 'application'
      ? groupQuestionsIntoPages(questions)
      : [{ title: null, questions }]
  const [pageIndex, setPageIndex] = useState(0)
  const lastPage = pages.length - 1
  const currentPage = pages[Math.min(pageIndex, Math.max(lastPage, 0))]

  return (
    <Card className="sm:p-8">
      <p className="text-text-subtle text-sm">{roleLabel(role)}</p>
      <h2 className="text-text-default mb-8 text-xl font-semibold">
        {cycleName} {kind === 'application' ? 'Application' : 'Written Review'}
      </h2>

      {description && pageIndex === 0 && (
        <MarkdownContent className="text-text-secondary mb-8 text-base">
          {description}
        </MarkdownContent>
      )}

      {currentPage?.title && (
        <h3 className="text-text-default mb-4 text-lg font-semibold">
          {currentPage.title}
        </h3>
      )}

      <div className="flex flex-col gap-6">
        {(currentPage?.questions ?? []).map((question) => (
          <PreviewField key={question.id} question={question} />
        ))}
        {questions.length === 0 && (
          <p className="text-text-subtle text-sm">
            This form has no questions yet.
          </p>
        )}
      </div>

      {instructions && pageIndex === lastPage && (
        <MarkdownContent className="text-text-secondary mt-8 text-base">
          {instructions}
        </MarkdownContent>
      )}

      {pages.length > 1 && (
        <div className="mt-8 flex items-center justify-between border-t border-gray-100 pt-6">
          <button
            type="button"
            onClick={() => setPageIndex((i) => Math.max(0, i - 1))}
            disabled={pageIndex === 0}
            className="text-text-secondary flex items-center gap-1.5 rounded-md border border-gray-200 px-3 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-40"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </button>
          <span className="text-text-subtle text-xs">
            Page {pageIndex + 1} of {pages.length}
          </span>
          <button
            type="button"
            onClick={() => setPageIndex((i) => Math.min(lastPage, i + 1))}
            disabled={pageIndex === lastPage}
            className="text-text-secondary flex items-center gap-1.5 rounded-md border border-gray-200 px-3 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-40"
          >
            Next
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </Card>
  )
}
