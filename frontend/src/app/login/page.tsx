import Image from 'next/image'
import { Suspense } from 'react'
import { HelpContact } from '@/components/HelpContact'
import LoginForm from './LoginForm'

export default function LoginPage() {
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
            Sign in to Generate Portal
          </h1>
        </div>

        <Suspense>
          <LoginForm />
        </Suspense>
      </div>

      <HelpContact className="w-full max-w-sm self-end" />
    </div>
  )
}
