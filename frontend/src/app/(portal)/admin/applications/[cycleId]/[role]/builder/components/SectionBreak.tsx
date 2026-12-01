import { useState } from 'react'
import { Plus, X } from 'lucide-react'

export function SectionHeader({
  title,
  placeholder,
  autoFocus,
  onRename,
  onRemove,
}: {
  title: string
  placeholder: string
  autoFocus?: boolean
  onRename: (title: string) => void
  onRemove?: () => void
}) {
  const [prevTitle, setPrevTitle] = useState(title)
  const [draft, setDraft] = useState(title)
  if (title !== prevTitle) {
    setPrevTitle(title)
    setDraft(title)
  }

  function commit() {
    const trimmed = draft.trim()
    if (trimmed === title) return
    if (!trimmed) {
      setDraft(title)
      return
    }
    onRename(trimmed)
  }

  return (
    <div className="group/section flex items-center gap-3 pt-2">
      <input
        aria-label="Section title"
        value={draft}
        autoFocus={autoFocus}
        onFocus={(e) => autoFocus && e.currentTarget.select()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            setDraft(title)
            e.currentTarget.blur()
          }
        }}
        placeholder={placeholder}
        size={Math.max(draft.length, placeholder.length, 8)}
        className="font-display text-ink placeholder:text-text-faint max-w-full min-w-0 border border-transparent bg-transparent px-1.5 py-1 text-sm font-bold tracking-wider uppercase outline-none hover:border-gray-200 focus:border-gray-300 focus:bg-white"
      />
      <div className="h-px flex-1 bg-gray-300" />
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label="Remove section break"
          title="Remove section (merges into the one above)"
          className="text-text-faint hover:text-text-subtle p-1 opacity-0 transition-opacity group-hover/section:opacity-100 hover:bg-gray-100 focus-visible:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}

export function InsertSection({ onInsert }: { onInsert: () => void }) {
  return (
    <div className="group/insert -my-3 flex h-6 items-center">
      <button
        type="button"
        onClick={onInsert}
        className="text-text-faint hover:text-ink flex w-full items-center gap-2 text-xs opacity-50 transition-opacity group-hover/insert:opacity-100 focus-visible:opacity-100"
      >
        <span className="h-px flex-1 border-t border-dashed border-gray-300" />
        <span className="flex items-center gap-1 bg-gray-50 px-2">
          <Plus className="h-3.5 w-3.5" />
          New section here
        </span>
        <span className="h-px flex-1 border-t border-dashed border-gray-300" />
      </button>
    </div>
  )
}
