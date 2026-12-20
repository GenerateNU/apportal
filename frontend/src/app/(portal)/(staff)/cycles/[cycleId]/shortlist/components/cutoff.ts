import type { ReviewRankingEntry } from '@/generated/model/reviewRankingEntry'
import type { CutoffMode } from '@/lib/queries/review-ranking'

export type CutoffDraft = { mode: CutoffMode | 'none'; value: number }

export function cutoffScore(
  entries: ReviewRankingEntry[],
  draft: CutoffDraft
): number | null {
  if (draft.mode === 'min_score') return draft.value
  if (draft.mode !== 'top_n' || !(draft.value >= 1)) return null
  const scored = entries.filter((e) => e.normalized_score != null)
  return (
    scored[Math.min(draft.value, scored.length) - 1]?.normalized_score ?? null
  )
}

// elsewhere: passes another routed option's cutoff, which keeps them in whatever this one says.
export type RankRow = ReviewRankingEntry & { elsewhere: boolean }

// The entries one routed option ranks, carrying that option's score; null is the unsplit ranking.
export function laneView(
  entries: ReviewRankingEntry[],
  lane: string | null
): RankRow[] {
  if (lane === null) return entries.map((e) => ({ ...e, elsewhere: false }))
  const rows: RankRow[] = []
  for (const e of entries) {
    const own = e.option_scores?.find((o) => o.option === lane)
    if (!own) continue
    rows.push({
      ...e,
      review_count: own.review_count,
      normalized_score: own.normalized_score,
      scaled_average: own.scaled_average,
      rank: own.rank,
      above_cutoff: own.above_cutoff,
      elsewhere: !!e.option_scores?.some(
        (o) => o.option !== lane && o.above_cutoff
      ),
    })
  }
  return rows.sort(
    (a, b) =>
      (a.rank ?? Infinity) - (b.rank ?? Infinity) ||
      a.application_id.localeCompare(b.application_id)
  )
}

export function previewEntries(rows: RankRow[], draft: CutoffDraft) {
  const bar = cutoffScore(rows, draft)
  return rows.map((e) => {
    const above =
      draft.mode === 'chief_votes'
        ? e.chief_votes_for >= draft.value
        : bar != null && e.normalized_score != null && e.normalized_score >= bar
    const passes = above || e.elsewhere
    return { ...e, above_cutoff: above, passes, included: e.override ?? passes }
  })
}

export const ADVANCEABLE_STAGES = new Set([
  'submitted',
  'lead_review',
  'chief_review',
])
