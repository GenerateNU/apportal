import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { FieldOption } from '@/lib/candidate-views/fields'
import { FieldListEditor } from './FieldListEditor'
import { LayoutPicker } from './LayoutPicker'
import { SortPicker } from './SortPicker'

const field = (key: string, label: string): FieldOption => ({
  key,
  kind: 'rating',
  label,
  group: 'Interview',
  groupable: true,
  showable: true,
})
const catalog = [
  field('rating', 'Interview rating'),
  field('score_avg:s1', 'Craft avg'),
  field('teams_count', 'Teams interested'),
]
const noop = () => {}

describe('LayoutPicker', () => {
  it('marks the chosen layout', () => {
    const html = renderToStaticMarkup(
      <LayoutPicker value="table" onChange={noop} />
    )
    expect(html).toMatch(/aria-checked="true"[^>]*>.*?Table/)
    expect(html).toMatch(/aria-checked="false"[^>]*>.*?Board/)
  })
})

describe('FieldListEditor', () => {
  it("leaves out a board's grouping field, which cards don't repeat", () => {
    const html = renderToStaticMarkup(
      <FieldListEditor
        catalog={catalog}
        value={['rating', 'score_avg:s1']}
        onChange={noop}
        omit="rating"
      />
    )
    expect(html).toContain('Craft avg')
    expect(html).not.toContain('Interview rating')
  })
})

describe('SortPicker', () => {
  it('shows the direction and a clear button once a field is picked', () => {
    const html = renderToStaticMarkup(
      <SortPicker catalog={catalog} value="score_avg:s1:desc" onChange={noop} />
    )
    expect(html).toContain('Highest first')
    expect(html).toContain('Clear sort')
  })

  it('shows only the picker with no sort', () => {
    const html = renderToStaticMarkup(
      <SortPicker catalog={catalog} value={undefined} onChange={noop} />
    )
    expect(html).not.toContain('Clear sort')
  })
})
