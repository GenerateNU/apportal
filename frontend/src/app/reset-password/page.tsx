import Image from 'next/image'
import { HelpContact } from '@/components/HelpContact'
import ResetPasswordForm from './ResetPasswordForm'

export default function ResetPasswordPage() {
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
            Choose a new password
          </h1>
        </div>

        <ResetPasswordForm />
      </div>

      <HelpContact className="w-full max-w-sm self-end" />
    </div>
  )
}
