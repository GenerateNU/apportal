'use client'

import { AUTH_SUBMIT } from '@/components/auth/AuthShell'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { confirmPasswordError, newPasswordError } from '@/lib/auth/form-rules'
import { AuthField } from '@/components/auth/AuthField'

export default function ResetPasswordForm() {
  const router = useRouter()

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [tried, setTried] = useState(false)
  const errors = {
    password: newPasswordError(password),
    confirmPassword: confirmPasswordError(confirmPassword, password),
  }
  const invalid = Object.values(errors).some(Boolean)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const password = String(fields.get('password') ?? '')
    setPassword(password)
    const confirmPassword = String(fields.get('confirmPassword') ?? '')
    setConfirmPassword(confirmPassword)
    setError(null)
    setTried(true)
    if (
      newPasswordError(password) ||
      confirmPasswordError(confirmPassword, password)
    )
      return

    setIsSubmitting(true)

    const supabase = createClient()
    const { error } = await supabase.auth.updateUser({ password })

    if (error) {
      setError(error.message)
      setIsSubmitting(false)
      return
    }

    router.push('/')
    router.refresh()
  }

  return (
    <form onSubmit={handleSubmit} className="flex w-full flex-col gap-4">
      <AuthField
        id="password"
        label="New password"
        type="password"
        autoComplete="new-password"
        placeholder="At least 8 characters"
        value={password}
        onChange={setPassword}
        error={errors.password}
        showError={tried}
      />

      <AuthField
        id="confirmPassword"
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
        placeholder="Re-enter your new password"
        value={confirmPassword}
        onChange={setConfirmPassword}
        error={errors.confirmPassword}
        showError={tried}
      />

      {error && <p className="text-sm text-red-600">{error}</p>}

      <button
        type="submit"
        disabled={isSubmitting}
        aria-disabled={invalid}
        className={AUTH_SUBMIT}
      >
        {isSubmitting ? 'Saving…' : 'Update password'}
      </button>
    </form>
  )
}
