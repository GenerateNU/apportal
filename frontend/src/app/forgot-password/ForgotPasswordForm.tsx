'use client'

import { AUTH_SUBMIT } from '@/components/auth/AuthShell'
import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { validEmailError } from '@/lib/auth/form-rules'
import { AuthField } from '@/components/auth/AuthField'

export default function ForgotPasswordForm() {
  const searchParams = useSearchParams()
  const linkInvalid = searchParams.get('error') === 'invalid_link'
  const linkFailureReason = searchParams.get('reason')

  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [sent, setSent] = useState(false)
  const [tried, setTried] = useState(false)
  const emailInvalid = validEmailError(email)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const email = String(fields.get('email') ?? '')
    setEmail(email)
    setError(null)
    setTried(true)
    if (validEmailError(email)) return
    setIsSubmitting(true)

    const supabase = createClient()
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/confirm?next=/reset-password`,
    })

    if (error) {
      setError(error.message)
      setIsSubmitting(false)
      return
    }

    setSent(true)
    setIsSubmitting(false)
  }

  // Same confirmation whether or not the address has an account — the reset
  // form must not become a way to test which emails are registered.
  if (sent) {
    return (
      <div className="flex w-full flex-col gap-4">
        <p className="bg-green-50 px-3 py-2 text-sm text-green-700">
          If an account exists for {email}, a reset link is on its way. The link
          expires in one hour.
        </p>
        <p className="text-text-secondary text-center text-sm">
          <Link href="/login" className="text-ink font-medium">
            Back to sign in
          </Link>
        </p>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="flex w-full flex-col gap-4">
      {linkInvalid && (
        <p className="bg-amber-50 px-3 py-2 text-sm text-amber-700">
          That reset link is invalid or has expired. Request a new one below.
          {linkFailureReason && (
            <span className="mt-1 block text-xs opacity-80">
              {linkFailureReason}
            </span>
          )}
        </p>
      )}

      <AuthField
        id="email"
        label="Email"
        type="email"
        autoComplete="email"
        placeholder="you@example.com"
        value={email}
        onChange={setEmail}
        error={emailInvalid}
        showError={tried}
      />

      {error && <p className="text-sm text-red-600">{error}</p>}

      <button
        type="submit"
        disabled={isSubmitting}
        aria-disabled={!!emailInvalid}
        className={AUTH_SUBMIT}
      >
        {isSubmitting ? 'Sending…' : 'Send reset link'}
      </button>

      <p className="text-text-secondary text-center text-sm">
        Remembered it?{' '}
        <Link href="/login" className="text-ink font-medium">
          Sign in
        </Link>
      </p>
    </form>
  )
}
