import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { InterviewQuestion, InterviewSection } from '@/lib/api/types'
import { DEFAULT_VIEW_CONFIG } from '@/lib/candidate-views/config'
import { FilterSetEditor } from './FilterSetEditor'
import { MultiPick } from './MultiPick'

const noop = () => {}

describe('MultiPick', () => {
  const options = [
    { value: 'a', label: 'Alpha' },
    { value: 'b', label: 'Beta' },
  ]

  it('lists what is picked, or prompts for a pick', () => {
    expect(
      renderToStaticMarkup(
        <MultiPick label="L" options={options} value={['b']} onChange={noop} />
      )
    ).toContain('Beta')
    expect(
      renderToStaticMarkup(
        <MultiPick label="L" options={options} value={[]} onChange={noop} />
      )
    ).toContain('Pick values…')
  })
})

describe('FilterSetEditor', () => {
  const render = (value = DEFAULT_VIEW_CONFIG) =>
    renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <FilterSetEditor
          cycleId="c"
          roleId="r"
          value={value}
          onChange={noop}
          sections={[{ id: 's1', name: 'Craft' }] as InterviewSection[]}
          interviewQuestions={
            [
              {
                id: 'track',
                question_text: 'Track',
                question_type: 'multiple_choice',
                options: ['Research'],
              },
            ] as InterviewQuestion[]
          }
        />
      </QueryClientProvider>
    )

  it('splits filters into interview and application, each with its own add button', () => {
    const html = render()
    expect(html).toContain('Add interview filter')
    expect(html).toContain('Add application filter')
  })

  it('reads each filter as field, operator and value', () => {
    const html = render({
      ...DEFAULT_VIEW_CONFIG,
      rating_filters: ['must_hire'],
      interview_answer_filters: [
        { question_id: 'track', values: ['Research'] },
      ],
      score_filters: [{ section_ids: ['s1'], min: 4, average: true }],
      answer_filters: [
        { question_id: 'gone', question_type: 'dropdown', values: ['x'] },
      ],
    })
    expect(html).toContain('Interview rating')
    expect(html).toContain('Must hire')
    expect(html).toContain('Track')
    expect(html).toContain('Craft score')
    expect(html).toContain('Deleted question')
  })
})
