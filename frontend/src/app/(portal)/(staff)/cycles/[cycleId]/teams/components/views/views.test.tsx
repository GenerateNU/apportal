import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ApplicationSummary } from '@/lib/api/types'
import type { FieldOption } from '@/lib/candidate-views/fields'
import { DEFAULT_VIEW_CONFIG } from '@/lib/candidate-views/config'
import type { CandidateView } from '@/lib/queries/candidate-views'
import { CandidateCard } from './CandidateCard'
import { ViewBoard } from './ViewBoard'
import { ViewTable } from './ViewTable'
import { ViewSummary } from './ViewSummary'
import { ViewTabs } from './ViewTabs'

const app = (id: string, name: string) =>
  ({
    id,
    full_name: name,
    user_nuid: id,
    tag_ids: [],
  }) as unknown as ApplicationSummary

const score: FieldOption = {
  key: 'score_avg:total',
  kind: 'score_avg',
  label: 'Interview score avg',
  group: 'Interview',
  groupable: false,
  showable: true,
}

const noop = () => {}

describe('CandidateCard', () => {
  it("shows the name and the view's chosen details", () => {
    const html = renderToStaticMarkup(
      <CandidateCard
        app={app('a', 'Ana Patel')}
        fields={[score]}
        values={{ 'score_avg:total': 4.25 }}
        tagById={new Map()}
        onOpen={noop}
      />
    )
    expect(html).toContain('Ana Patel')
    expect(html).toContain('Interview score avg')
    expect(html).toContain('4.3')
  })
})

describe('ViewBoard', () => {
  it('renders a column per lane with its count, and says when one is empty', () => {
    const html = renderToStaticMarkup(
      <ViewBoard
        lanes={[
          { key: 'x', label: 'Strong', appIds: ['a', 'b'] },
          { key: 'y', label: 'Maybe', appIds: [] },
        ]}
        byId={
          new Map([
            ['a', app('a', 'Ana')],
            ['b', app('b', 'Ben')],
          ])
        }
        columns={{}}
        fields={[]}
        tagById={new Map()}
        onOpen={noop}
      />
    )
    expect(html).toContain('aria-label="Strong"')
    expect(html).toContain('Ana')
    expect(html).toContain('Ben')
    expect(html).toContain('>2<')
    expect(html).toContain('No one')
  })
})

describe('colours', () => {
  const rating: FieldOption = {
    key: 'rating',
    kind: 'rating',
    label: 'Interview rating',
    group: 'Interview',
    groupable: true,
    showable: true,
  }

  it('colours rating lanes and edges their cards to match', () => {
    const html = renderToStaticMarkup(
      <ViewBoard
        lanes={[{ key: 'must_hire', label: 'Must hire', appIds: ['a'] }]}
        byId={new Map([['a', app('a', 'Ana')]])}
        columns={{}}
        fields={[]}
        groupField={rating}
        tagById={new Map()}
        onOpen={noop}
      />
    )
    expect(html).toContain('bg-green-100')
    expect(html).toContain('border-l-green-400')
  })

  it('shows ratings in a table as coloured badges', () => {
    const html = renderToStaticMarkup(
      <ViewTable
        rows={[app('a', 'Ana')]}
        columns={{ a: { rating: 'do_not_hire' } }}
        fields={[rating]}
        tagById={new Map()}
        onOpen={noop}
      />
    )
    expect(html).toMatch(/bg-red-100[^>]*>Do not hire/)
  })
})

describe('ViewTabs', () => {
  const view = {
    id: 'v1',
    name: 'Strong technical',
    config: DEFAULT_VIEW_CONFIG,
  } as CandidateView
  const render = (canManage: boolean, value = 'v1') =>
    renderToStaticMarkup(
      <ViewTabs
        views={[view]}
        value={value}
        onChange={noop}
        canManage={canManage}
        onNew={noop}
        onEdit={noop}
        onDelete={noop}
      />
    )

  it('lists the built-ins and saved views for everyone', () => {
    const html = render(false)
    expect(html).toContain('By rating')
    expect(html).toContain('By team')
    expect(html).toContain('Strong technical')
    expect(html).not.toContain('New view')
    expect(html).not.toContain('Edit Strong technical')
  })

  it('gives chiefs new, edit and delete', () => {
    const html = render(true)
    expect(html).toContain('New view')
    expect(html).toContain('Edit Strong technical')
    expect(html).toContain('Delete Strong technical')
    expect(render(true, 'rating')).not.toContain('Edit Strong technical')
  })
})

describe('ViewSummary', () => {
  const pill = (n: number) => ({ field: `F${n}`, op: 'is', value: `V${n}` })

  it('shows the count, each filter as field / op / value, and the layout', () => {
    const html = renderToStaticMarkup(
      <ViewSummary
        filters={[{ field: 'Craft avg', op: 'at least', value: '4' }]}
        layout={{ groupBy: 'Track', sort: { field: 'Craft avg', desc: true } }}
        count={3}
      />
    )
    expect(html).toContain('3 candidates')
    expect(html).toContain('title="Craft avg at least 4"')
    expect(html).toMatch(/Grouped by<\/span><span[^>]*>Track/)
    expect(html).toMatch(/title="Highest first"/)
    expect(html).not.toContain('·')
  })

  it('folds filters past the fourth behind a toggle', () => {
    const html = renderToStaticMarkup(
      <ViewSummary filters={[1, 2, 3, 4, 5, 6].map(pill)} layout={{}} />
    )
    expect(html).toContain('F4')
    expect(html).not.toContain('F5')
    expect(html).toContain('+2 more')
  })

  it('shows nothing about filters when a view has none', () => {
    const html = renderToStaticMarkup(<ViewSummary filters={[]} layout={{}} />)
    expect(html).not.toContain('Filters')
    expect(html).not.toContain('No filters')
  })
})
