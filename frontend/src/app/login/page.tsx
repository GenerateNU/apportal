import { Suspense } from 'react'
import { AuthShell } from '@/components/auth/AuthShell'
import LoginForm from './LoginForm'

export default function LoginPage() {
  return (
    <AuthShell
      title="Sign in to Generate"
      subtitle="Please sign in or create an account to apply."
    >
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthShell>
  )
}
