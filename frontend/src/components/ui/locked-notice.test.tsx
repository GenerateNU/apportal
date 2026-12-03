import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LockedNotice } from './locked-notice'

describe('LockedNotice', () => {
  it('shows its message with a decorative lock icon', () => {
    const html = renderToStaticMarkup(
      <LockedNotice>Submit yours to see others.</LockedNotice>
    )
    expect(html).toContain('Submit yours to see others.')
    expect(html).toContain('aria-hidden="true"')
    expect(html).toContain('<svg')
  })

  it('accepts extra classes', () => {
    const html = renderToStaticMarkup(
      <LockedNotice className="mt-4">Locked</LockedNotice>
    )
    expect(html).toContain('mt-4')
  })
})
