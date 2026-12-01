'use client'

import { useSave } from './SaveTracker'
import { useLayoutEffect, useRef, useState } from 'react'
import { Info } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Tooltip } from '@/components/Tooltip'

const FORMATTING = [
  ['# Heading', 'Large heading'],
  ['## Subheading', 'Smaller heading'],
  ['**bold**', 'Bold'],
  ['_italic_', 'Italic'],
  ['- item', 'Bulleted list'],
  ['1. item', 'Numbered list'],
  ['[text](https://…)', 'Link'],
]
import { useUpdateApplicationTemplate } from '@/lib/queries/application-templates'

// Editable free-text block shown before/after the question list in the
// builder — persists to ApplicationTemplate.description (before) or
// .instructions (after), which the applicant-facing form renders in the same
// positions.
export function TemplateTextBlock({
  cycleId,
  role,
  field,
  label,
  placeholder,
  value,
}: {
  cycleId: string
  role: string
  field: 'description' | 'instructions'
  label: string
  placeholder: string
  value?: string
}) {
  const updateTemplate = useUpdateApplicationTemplate()
  const save = useSave()

  const persisted = value ?? ''
  const [prevValue, setPrevValue] = useState(persisted)
  const [text, setText] = useState(persisted)
  if (persisted !== prevValue) {
    setPrevValue(persisted)
    setText(persisted)
  }

  const ref = useRef<HTMLTextAreaElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [overflowing, setOverflowing] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    const cap = expanded ? Infinity : 384
    el.style.height = `${Math.min(el.scrollHeight + 2, cap)}px`
    setOverflowing(el.scrollHeight + 2 > 384)
  }, [text, expanded])
  const words = text.trim() ? text.trim().split(/\s+/).length : 0

  function commit() {
    const trimmed = text.trim()
    if (trimmed === persisted) return
    save(updateTemplate, {
      cycleId,
      roleId: role,
      body:
        field === 'description'
          ? { description: trimmed }
          : { instructions: trimmed },
    })
  }

  return (
    <div className="border border-dashed border-gray-300 bg-white px-4 py-4 sm:px-6 sm:py-5">
      <p className="text-text-subtle mb-2 text-sm font-medium">{label}</p>
      <textarea
        ref={ref}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        placeholder={placeholder}
        rows={3}
        className={cn(
          'text-text-default w-full resize-none rounded-md border border-transparent px-1.5 py-1 text-base outline-none hover:border-gray-200 focus:border-gray-300',
          overflowing && !expanded ? 'overflow-y-auto' : 'overflow-hidden'
        )}
      />
      <div className="text-text-faint mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
        <Tooltip
          label={
            <span className="flex flex-col gap-0.5 py-0.5 font-mono">
              {FORMATTING.map(([syntax, result]) => (
                <span key={syntax} className="flex justify-between gap-6">
                  <span>{syntax}</span>
                  <span className="text-text-subtle font-sans">{result}</span>
                </span>
              ))}
            </span>
          }
        >
          <span className="hover:text-text-subtle flex cursor-help items-center gap-1">
            <Info className="h-3 w-3" />
            Formatting help
          </span>
        </Tooltip>
        <span className="flex items-center gap-3">
          {words > 0 && (
            <span className="tabular-nums">
              {words.toLocaleString()} {words === 1 ? 'word' : 'words'}
            </span>
          )}
          {overflowing && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="text-ink font-medium underline-offset-2 hover:underline"
            >
              {expanded ? 'Collapse' : 'Show all'}
            </button>
          )}
        </span>
      </div>
    </div>
  )
}
