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
