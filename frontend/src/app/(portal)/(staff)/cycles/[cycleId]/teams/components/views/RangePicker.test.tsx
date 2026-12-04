import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { RangePicker, parseNumber, scaleOf } from './RangePicker'

const noop = () => {}
const render = (props: Partial<Parameters<typeof RangePicker>[0]>) =>
  renderToStaticMarkup(<RangePicker label="Craft" onChange={noop} {...props} />)

describe('RangePicker', () => {
  it('shows one box for a one-sided range', () => {
    const html = render({ min: 4 })
    expect(html).toContain('aria-label="Craft comparison"')
    expect(html).toContain('value="4"')
    expect(html).not.toContain('>and<')
  })

  it('shows two boxes only for between', () => {
    const html = render({ min: 2, max: 4 })
    expect(html).toContain('>and<')
    expect(html).toContain('aria-label="Craft upper value"')
  })

  it("picks from a score question's scale instead of typing", () => {
    const html = render({ min: 3, scale: [1, 2, 3, 4, 5] })
    expect(html).not.toContain('type="number"')
  })
})

describe('scaleOf', () => {
  it("lists a score question's values, if it has a scale", () => {
    expect(scaleOf({ score_min: 1, score_max: 3 })).toEqual([1, 2, 3])
    expect(scaleOf({ score_min: null, score_max: 5 })).toBeUndefined()
  })
})

describe('parseNumber', () => {
  it('rounds to a whole number for score questions, keeps decimals otherwise', () => {
    expect(parseNumber('3.6', true)).toBe(4)
    expect(parseNumber('3.5', false)).toBe(3.5)
    expect(parseNumber('', true)).toBeUndefined()
  })
})
