import Image from 'next/image'
import { Suspense } from 'react'
import { HelpContact } from '@/components/HelpContact'
import ForgotPasswordForm from './ForgotPasswordForm'

export default function ForgotPasswordPage() {
  return (
    <div className="grid min-h-dvh grid-rows-[1fr_auto_1fr] justify-items-center gap-6 bg-gray-50 px-4 py-8">
      <div aria-hidden />
      <div className="flex w-full max-w-sm flex-col gap-6 rounded-lg border border-gray-100 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-col items-center gap-2">
          <Image
            src="/GenerateNU Logo.png"
            alt="GenerateNU"
            width={36}
            height={36}
            className="object-contain"
          />
          <h1 className="text-text-default text-lg font-semibold">
            Reset your password
          </h1>
          <p className="text-text-secondary text-center text-sm">
            Enter your email and we&apos;ll send you a link to set a new
            password.
          </p>
        </div>

        <Suspense>
          <ForgotPasswordForm />
        </Suspense>
      </div>

      <HelpContact className="w-full max-w-sm self-end" />
    </div>
  )
}
