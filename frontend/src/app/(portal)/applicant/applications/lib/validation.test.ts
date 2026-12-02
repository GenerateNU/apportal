import { describe, expect, it } from 'vitest'
import type { FieldQuestion } from '../components/QuestionField'
import { answerError, wordCount, wordLimitMessage } from './validation'

const long = (max_words?: number | null): FieldQuestion => ({
  id: 'q1',
  question_text: 'Why Generate?',
  question_type: 'long_answer',
  is_required: false,
  options: null,
  max_words,
})

describe('wordCount', () => {
  it('counts words the way the server does, whatever the spacing', () => {
    expect(wordCount('')).toBe(0)
    expect(wordCount('   ')).toBe(0)
    expect(wordCount('one')).toBe(1)
    expect(wordCount('  one two\nthree\t four  ')).toBe(4)
  })
})

describe('answerError with a word limit', () => {
  it('passes at the limit and fails one word over', () => {
    expect(answerError(long(3), { text: 'one two three' })).toBeUndefined()
    expect(answerError(long(3), { text: 'one two three four' })).toBe(
      wordLimitMessage(3)
    )
  })

  it('ignores the limit when there is none or the type has no words', () => {
    expect(answerError(long(null), { text: 'a '.repeat(500) })).toBeUndefined()
    expect(
      answerError(
        { ...long(1), question_type: 'checkbox', options: ['a', 'b'] },
        { options: ['a', 'b'] }
      )
    ).toBeUndefined()
  })
})

const linkOrFile = (
  question_type: FieldQuestion['question_type']
): FieldQuestion => ({
  id: 'q2',
  question_text: 'Resume',
  question_type,
  is_required: true,
  options: null,
})

describe('answerError for link and file questions', () => {
  const link = { text: 'https://example.com' }
  const file = { filePath: 'applications/a/r.pdf', fileName: 'r.pdf' }
  it('accepts only what each type takes', () => {
    expect(answerError(linkOrFile('url'), link)).toBeUndefined()
    expect(answerError(linkOrFile('url'), file)).toBeDefined()
    expect(answerError(linkOrFile('file'), file)).toBeUndefined()
    expect(answerError(linkOrFile('file'), link)).toBeDefined()
    expect(answerError(linkOrFile('url_or_file'), link)).toBeUndefined()
    expect(answerError(linkOrFile('url_or_file'), file)).toBeUndefined()
  })
})
