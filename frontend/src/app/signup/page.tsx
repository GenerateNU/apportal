import { Suspense } from 'react'
import { AuthShell } from '@/components/auth/AuthShell'
import SignupForm from './SignupForm'

export default function SignupPage() {
  return (
    <AuthShell title="Create your Generate account">
      <Suspense>
        <SignupForm />
      </Suspense>
    </AuthShell>
  )
}
