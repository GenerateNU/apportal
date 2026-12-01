'use client'

import { AUTH_SUBMIT } from '@/components/auth/AuthShell'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { APIError } from '@/lib/api/client'
import { ensureProfile } from '@/lib/auth/ensure-profile'
import { isApplyPath, safeRedirect, withRedirect } from '@/lib/auth/redirect'
import {
  confirmPasswordError,
  emailError,
  newPasswordError,
  nuidError,
  requiredError,
} from '@/lib/auth/form-rules'
import { AuthField } from '@/components/auth/AuthField'

export default function SignupForm() {
  const router = useRouter()
  const redirectTo = safeRedirect(useSearchParams().get('redirectTo'))
  const applying = isApplyPath(redirectTo)

  const [fullName, setFullName] = useState('')
  const [nuid, setNuid] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [confirmEmail, setConfirmEmail] = useState<string | null>(null)
  const [tried, setTried] = useState(false)
  const errors = {
    fullName: requiredError(fullName, 'Enter your full name.'),
    nuid: nuidError(nuid),
    email: emailError(email),
    password: newPasswordError(password),
    confirmPassword: confirmPasswordError(confirmPassword, password),
  }
  const invalid = Object.values(errors).some(Boolean)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const fullName = String(fields.get('fullName') ?? '')
    setFullName(fullName)
    const nuid = String(fields.get('nuid') ?? '')
    setNuid(nuid)
    const email = String(fields.get('email') ?? '')
    setEmail(email)
    const password = String(fields.get('password') ?? '')
    setPassword(password)
    const confirmPassword = String(fields.get('confirmPassword') ?? '')
    setConfirmPassword(confirmPassword)
    setError(null)
    setTried(true)
    if (
      requiredError(fullName, 'Enter your full name.') ||
      nuidError(nuid) ||
      emailError(email) ||
      newPasswordError(password) ||
      confirmPasswordError(confirmPassword, password)
    )
      return

    setIsSubmitting(true)

    const supabase = createClient()
    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { nuid: nuid.trim(), full_name: fullName.trim() },
        emailRedirectTo: `${window.location.origin}/auth/confirm?next=${encodeURIComponent(redirectTo)}`,
      },
    })

    if (signUpError) {
      setError(signUpError.message)
      setIsSubmitting(false)
      return
    }

    if (!data.session) {
      setConfirmEmail(email)
      setIsSubmitting(false)
      return
    }

    try {
      await ensureProfile(data.session)
    } catch (err) {
      setError(
        err instanceof APIError && err.status === 409
          ? 'That NUID is already registered.'
          : 'Account created, but saving your profile failed. Sign in to try again.'
      )
      setIsSubmitting(false)
      return
    }

    router.push(redirectTo)
    router.refresh()
  }

  if (confirmEmail) {
    return (
      <div className="flex w-full flex-col gap-3 text-center">
        <p className="text-ink font-semibold">Check your email</p>
        <p className="text-text-muted text-sm">
          We sent a confirmation link to {confirmEmail}. Open it to finish
          creating your account.
        </p>
        <Link
          href={withRedirect('/login', redirectTo)}
          className="text-ink text-sm underline"
        >
          Back to sign in
        </Link>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="flex w-full flex-col gap-4">
      {applying && (
        <p className="text-text-secondary border border-gray-200 bg-gray-50 px-3 py-2 text-sm">
          Please create an account to apply.
        </p>
      )}
      <AuthField
        id="fullName"
        label="Full name"
        type="text"
        autoComplete="name"
        placeholder="Ava Silva"
        value={fullName}
        onChange={setFullName}
        error={errors.fullName}
        showError={tried}
      />

      <AuthField
        id="nuid"
        label="NUID"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={9}
        placeholder="9-digit NUID"
        value={nuid}
        onChange={setNuid}
        error={errors.nuid}
        showError={tried}
      />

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
        autoComplete="new-password"
        placeholder="At least 8 characters"
        value={password}
        onChange={setPassword}
        error={errors.password}
        showError={tried}
      />

      <AuthField
        id="confirmPassword"
        label="Confirm password"
        type="password"
        autoComplete="new-password"
        placeholder="Re-enter your password"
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
        {isSubmitting ? 'Creating account…' : 'Create account'}
      </button>

      <p className="text-text-secondary text-center text-sm">
        Already have an account?{' '}
        <Link
          href={withRedirect('/login', redirectTo)}
          className="text-ink font-medium"
        >
          Sign in
        </Link>
      </p>
    </form>
  )
}
