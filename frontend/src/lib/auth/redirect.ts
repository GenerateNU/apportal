export function safeRedirect(raw: string | null | undefined): string {
  return raw && raw.startsWith('/') && !raw.startsWith('//') ? raw : '/'
}

export function isApplyPath(path: string) {
  return (
    path.startsWith('/apply/') || path.startsWith('/applicant/applications/new')
  )
}

export function withRedirect(path: string, redirectTo: string) {
  return redirectTo === '/'
    ? path
    : `${path}?redirectTo=${encodeURIComponent(redirectTo)}`
}
