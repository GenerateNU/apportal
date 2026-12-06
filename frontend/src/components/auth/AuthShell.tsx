import Image from 'next/image'
import { HelpContact } from '@/components/HelpContact'

export const AUTH_BACKDROP =
  'grid min-h-dvh grid-rows-[1fr_auto_1fr] justify-items-center gap-6 bg-gray-50 bg-[radial-gradient(#d4d4d8_1px,transparent_1px)] bg-size-[20px_20px] px-4 py-6 sm:py-8'

export const AUTH_CARD =
  'w-full max-w-sm border border-gray-200 bg-white shadow-[4px_4px_0_0_#111111]'

export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className={AUTH_BACKDROP}>
      <div aria-hidden />
      <div className={AUTH_CARD}>
        <div className="flex flex-col gap-6 p-5 sm:p-8">
          <div className="flex flex-col items-center gap-4 text-center">
            <div className="flex items-center gap-2">
              <Image
                src="/GenerateNU Logo.png"
                alt=""
                width={28}
                height={28}
                className="object-contain"
              />
              <span className="font-display text-ink text-lg font-bold tracking-tight uppercase">
                Generate
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              <h1 className="font-display text-ink text-base font-bold tracking-wide uppercase">
                {title}
              </h1>
              {subtitle && (
                <p className="text-text-muted text-sm">{subtitle}</p>
              )}
            </div>
          </div>
          {children}
        </div>
      </div>
      <HelpContact className="w-full max-w-sm self-end bg-white" />
    </div>
  )
}

export const AUTH_SUBMIT =
  'font-display bg-ink hover:bg-ink/85 mt-2 h-11 px-3 sm:h-10 text-sm font-bold tracking-wide text-white uppercase transition-colors disabled:opacity-40 aria-disabled:opacity-40 aria-disabled:hover:bg-ink'
