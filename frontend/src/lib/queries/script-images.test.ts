import { describe, expect, it } from 'vitest'
import { imageMarkdown } from './script-images'
import { withImage } from '@/app/(portal)/(staff)/cycles/[cycleId]/interview-script/components/ScriptImage'

describe('script images', () => {
  it('uses the filename as alt text without breaking the Markdown', () => {
    expect(imageMarkdown('mockup [v2].png', 'https://x/y.png')).toBe(
      '![mockup v2](https://x/y.png)'
    )
  })

  it('puts the image on its own paragraph after any text', () => {
    expect(withImage('', '![a](u)')).toBe('![a](u)')
    expect(withImage('What would you change?  \n', '![a](u)')).toBe(
      'What would you change?\n\n![a](u)'
    )
  })
})
