import { describe, expect, it } from 'vitest'
import type {
  InterviewQuestion,
  InterviewSection,
  Question,
} from '@/lib/api/types'
import { DEFAULT_VIEW_CONFIG } from './config'
import { addFilter, buildFilterTargets, targetInUse } from './filters'

const targets = buildFilterTargets({
  interviewQuestions: [
    { id: 'track', question_text: 'Track', question_type: 'multiple_choice' },
    { id: 'vis', question_text: 'Visual', question_type: 'score' },
    { id: 'file', question_text: 'Upload', question_type: 'file' },
  ] as InterviewQuestion[],
  questions: [
    { id: 'year', question_text: 'Year', question_type: 'dropdown' },
    { id: 'why', question_text: 'Why', question_type: 'long_answer' },
  ] as Question[],
  sections: [{ id: 's1', name: 'Craft' }] as InterviewSection[],
  hasTags: true,
})
const t = (id: string) => targets.find((x) => x.id === id)!
const empty = DEFAULT_VIEW_CONFIG

describe('buildFilterTargets', () => {
  it('lists everything a view can filter on, grouped, minus file questions', () => {
    expect(targets.map((x) => [x.group, x.label])).toEqual([
      ['Interview', 'Interview rating'],
      ['Interview', 'Track'],
      ['Interview', 'Visual'],
      ['Interview scores', 'Whole interview score'],
      ['Interview scores', 'Craft score'],
      ['Application', 'Year'],
      ['Application', 'Why'],
      ['Applicant', 'Tags'],
      ['Applicant', 'Returner'],
    ])
  })
})

describe('addFilter', () => {
  it('starts each kind of filter empty, in the shape the backend takes', () => {
    expect(addFilter(empty, t('answer:year')).answer_filters).toEqual([
      { question_id: 'year', question_type: 'dropdown', values: [] },
    ])
    expect(addFilter(empty, t('answer:why')).answer_filters).toEqual([
      { question_id: 'why', question_type: 'long_answer', values: '' },
    ])
    expect(
      addFilter(empty, t('interview:vis')).interview_answer_filters
    ).toEqual([{ question_id: 'vis' }])
    expect(addFilter(empty, t('score:s1')).score_filters).toEqual([
      { section_ids: ['s1'], average: true },
    ])
    expect(addFilter(empty, t('score:total')).score_filters).toEqual([
      { average: true },
    ])
  })
})

describe('targetInUse', () => {
  it('greys out what is already filtered on, except scores', () => {
    const v = addFilter(addFilter(empty, t('answer:year')), t('score:s1'))
    expect(targetInUse(v, t('answer:year'), new Set())).toBe(true)
    expect(targetInUse(v, t('score:s1'), new Set())).toBe(false)
    expect(targetInUse(empty, t('rating'), new Set(['rating']))).toBe(true)
    expect(
      targetInUse({ ...empty, returner: false }, t('returner'), new Set())
    ).toBe(true)
  })
})
