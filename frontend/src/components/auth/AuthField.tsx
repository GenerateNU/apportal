'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'

export function AuthField({
  id,
  label,
  value,
  onChange,
  error,
  showError,
  aside,
  ...input
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  error?: string
  showError?: boolean
  aside?: React.ReactNode
} & Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'id' | 'value' | 'onChange'
>) {
  const [blurred, setBlurred] = useState(false)
  const visible = !!error && (showError || blurred || value !== '')
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="text-text-secondary text-sm font-medium">
          {label}
        </label>
        {aside}
      </div>
      <input
        id={id}
        name={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={() => setBlurred(true)}
        aria-invalid={visible}
        aria-describedby={visible ? `${id}-error` : undefined}
        className={cn(
          'text-text-default focus:ring-ink h-11 border px-3 text-base outline-none focus:ring-1 sm:h-10 sm:text-sm',
          visible
            ? 'border-red-500 focus:border-red-500'
            : 'focus:border-ink border-gray-300'
        )}
        {...input}
      />
      {visible && (
        <p id={`${id}-error`} className="text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  )
}
