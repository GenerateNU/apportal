'use client'

import { AUTH_SUBMIT } from '@/components/auth/AuthShell'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { ensureProfile } from '@/lib/auth/ensure-profile'
import { safeRedirect, withRedirect } from '@/lib/auth/redirect'
import { emailError, requiredError } from '@/lib/auth/form-rules'
import { AuthField } from '@/components/auth/AuthField'

export default function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const redirectTo = safeRedirect(searchParams.get('redirectTo'))
  const sessionExpired = searchParams.get('sessionExpired') === '1'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [tried, setTried] = useState(false)
  const errors = {
    email: emailError(email),
    password: requiredError(password, 'Enter your password.'),
  }
  const invalid = Object.values(errors).some(Boolean)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const email = String(fields.get('email') ?? '')
    setEmail(email)
    const password = String(fields.get('password') ?? '')
    setPassword(password)
    setError(null)
    setTried(true)
    if (emailError(email) || requiredError(password, 'Enter your password.'))
      return
    setIsSubmitting(true)

    const supabase = createClient()
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (error) {
      setError(error.message)
      setIsSubmitting(false)
      return
    }

    try {
      await ensureProfile(data.session)
    } catch {
      setError("Signed in, but we couldn't finish setting up your profile.")
      setIsSubmitting(false)
      return
    }

    router.push(redirectTo)
    router.refresh()
  }

  return (
    <form onSubmit={handleSubmit} className="flex w-full flex-col gap-4">
      {sessionExpired && (
        <p className="bg-amber-50 px-3 py-2 text-sm text-amber-700">
          Your session expired. Please sign in again.
        </p>
      )}

      <AuthField
        id="email"
        label="Email"
        type="email"
        autoComplete="email"
        placeholder="you@northeastern.edu"
        value={email}
        onChange={setEmail}
        error={errors.email}
        showError={tried}
      />

      <AuthField
        id="password"
        label="Password"
        type="password"
        autoComplete="current-password"
        placeholder="Your password"
        value={password}
        onChange={setPassword}
        error={errors.password}
        showError={tried}
        aside={
          <Link
            href="/forgot-password"
            className="text-text-muted hover:text-ink text-sm transition-colors"
          >
            Forgot password?
          </Link>
        }
      />

      {error && <p className="text-sm text-red-600">{error}</p>}

      <button
        type="submit"
        disabled={isSubmitting}
        aria-disabled={invalid}
        className={AUTH_SUBMIT}
      >
        {isSubmitting ? 'Signing in…' : 'Sign in'}
      </button>

      <p className="text-text-secondary text-center text-sm">
        Don&apos;t have an account?{' '}
        <Link
          href={withRedirect('/signup', redirectTo)}
          className="text-ink font-medium"
        >
          Sign up
        </Link>
      </p>
    </form>
  )
}
