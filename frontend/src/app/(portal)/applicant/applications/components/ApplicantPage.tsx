'use client'

import { useSearchParams } from 'next/navigation'

export const APPLY_HREF = '/applicant/applications'
export type ApplicationsTab = 'open' | 'mine'

export function applicationsHref(tab: ApplicationsTab) {
  return `${APPLY_HREF}?tab=${tab}`
}

// The Applications tab an application page was opened from, so its breadcrumb
// and back navigation return to that tab.
export function useOriginCrumb() {
  const tab = useSearchParams().get('from') === 'mine' ? 'mine' : 'open'
  return { label: 'Applications', href: applicationsHref(tab) }
}

export function ApplicantPage({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col px-5 py-8 sm:px-10 sm:py-12 lg:px-16 xl:px-24">
      {children}
    </div>
  )
}
