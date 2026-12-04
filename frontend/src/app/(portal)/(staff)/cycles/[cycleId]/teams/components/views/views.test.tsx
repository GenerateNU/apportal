import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ApplicationSummary } from '@/lib/api/types'
import type { FieldOption } from '@/lib/candidate-views/fields'
import { DEFAULT_VIEW_CONFIG } from '@/lib/candidate-views/config'
import type { CandidateView } from '@/lib/queries/candidate-views'
import { CandidateCard } from './CandidateCard'
import { ViewBoard } from './ViewBoard'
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
  it("lists the view's filters, count and layout", () => {
    const html = renderToStaticMarkup(
      <ViewSummary
        filters={['Rating: Must hire', 'Craft avg at least 4']}
        layout={['Grouped by Track']}
        count={3}
      />
    )
    expect(html).toContain('Rating: Must hire')
    expect(html).toContain('Craft avg at least 4')
    expect(html).toContain('3 candidates · Grouped by Track')
  })

  it('says when a view has no filters', () => {
    const html = renderToStaticMarkup(<ViewSummary filters={[]} layout={[]} />)
    expect(html).toContain('everyone in Decisions')
  })
})
