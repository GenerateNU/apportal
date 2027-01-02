'use client'

import { useRef } from 'react'
import { ImagePlus, Loader2 } from 'lucide-react'
import { useToast } from '@/components/ui/toast'
import { apiErrorDetail } from '@/lib/api/client'
import {
  SCRIPT_IMAGE_TYPES,
  useUploadScriptImage,
} from '@/lib/queries/script-images'
import { cn } from '@/lib/utils'

export function withImage(text: string, markdown: string) {
  return text.trim() ? `${text.trimEnd()}\n\n${markdown}` : markdown
}

export function useScriptImage(cycleId: string) {
  const upload = useUploadScriptImage(cycleId)
  const toast = useToast()
  function add(file: File, onInsert: (markdown: string) => void) {
    upload.mutate(file, {
      onSuccess: onInsert,
      onError: (err) =>
        toast(apiErrorDetail(err) || 'Couldn’t upload that image.', {
          variant: 'error',
        }),
    })
  }
  // Pasting an image into a script field uploads it instead of dropping the file.
  function onPaste(onInsert: (markdown: string) => void) {
    return (e: React.ClipboardEvent) => {
      const file = [...e.clipboardData.files].find((f) =>
        f.type.startsWith('image/')
      )
      if (!file) return
      e.preventDefault()
      add(file, onInsert)
    }
  }
  return { add, onPaste, uploading: upload.isPending }
}

export function ImageButton({
  image,
  onInsert,
  compact,
}: {
  image: ReturnType<typeof useScriptImage>
  onInsert: (markdown: string) => void
  compact?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={SCRIPT_IMAGE_TYPES}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) image.add(file, onInsert)
        }}
      />
      <button
        type="button"
        aria-label="Add image"
        title="Add image"
        disabled={image.uploading}
        onClick={() => input.current?.click()}
        className={cn(
          'text-text-subtle hover:text-ink flex w-fit items-center gap-1 disabled:opacity-50',
          compact ? 'p-1' : 'text-xs'
        )}
      >
        {image.uploading ? (
          <Loader2 size={compact ? 14 : 12} className="animate-spin" />
        ) : (
          <ImagePlus size={compact ? 14 : 12} />
        )}
        {!compact && 'Add image'}
      </button>
    </>
  )
}
