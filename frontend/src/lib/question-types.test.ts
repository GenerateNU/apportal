import { describe, expect, it } from 'vitest'
import { isLinkOrFile, takesFile, takesLink } from './question-types'

describe('link and file question types', () => {
  it('splits link-only, upload-only and either', () => {
    expect([takesLink('url'), takesFile('url')]).toEqual([true, false])
    expect([takesLink('file'), takesFile('file')]).toEqual([false, true])
    expect([takesLink('url_or_file'), takesFile('url_or_file')]).toEqual([
      true,
      true,
    ])
    expect(isLinkOrFile('long_answer')).toBe(false)
  })
})
