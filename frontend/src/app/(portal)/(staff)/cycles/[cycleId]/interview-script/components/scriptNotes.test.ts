import { describe, expect, it } from 'vitest'
import { scriptNotesTemplate } from './scriptNotes'

describe('scriptNotesTemplate', () => {
  it('gives each question a heading with its follow-ups', () => {
    const md = scriptNotesTemplate({
      questions: [
        { prompt: 'Tell me about yourself.', followUps: ['Why CS?', ''] },
        { prompt: 'A project you are proud of.' },
      ],
      challenge_tracks: [
        { label: 'Frontend', followUps: ['How would you cache this?'] },
        { label: 'Empty', followUps: [''] },
      ],
    })
    expect(md).toContain('## Behavioral questions')
    expect(md).toContain(
      '### 1. Tell me about yourself.\n> Follow-ups: Why CS?'
    )
    expect(md).toContain('### 2. A project you are proud of.')
    expect(md).toContain('### Frontend')
    expect(md).toContain('#### How would you cache this?')
    expect(md).not.toContain('Empty')
    expect(md).not.toMatch(/\n{3,}/)
  })

  it('is empty-ish for an empty script', () => {
    expect(scriptNotesTemplate({ questions: [], challenge_tracks: [] })).toBe(
      '\n'
    )
  })
})
