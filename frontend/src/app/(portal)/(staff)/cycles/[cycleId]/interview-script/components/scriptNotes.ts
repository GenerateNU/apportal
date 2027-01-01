import type { InterviewScript } from '@/lib/api/types'

// A heading per question with room underneath, for an interviewer's notes.
export function scriptNotesTemplate(
  script: Pick<InterviewScript, 'questions' | 'challenge_tracks'>
): string {
  const blocks: string[] = []
  const question = (heading: string, followUps: string[] = []) => {
    const asks = followUps.filter(Boolean)
    blocks.push(
      asks.length ? `${heading}\n> Follow-ups: ${asks.join(' · ')}\n` : heading,
      ''
    )
  }
  if (script.questions.length) {
    blocks.push('## Behavioral questions', '')
    script.questions.forEach((q, i) =>
      question(`### ${i + 1}. ${q.prompt}`, q.followUps)
    )
  }
  const tracks = script.challenge_tracks.filter((t) =>
    t.followUps.some(Boolean)
  )
  if (tracks.length) {
    blocks.push('## Challenge questions', '')
    for (const t of tracks) {
      blocks.push(`### ${t.label}`, '')
      t.followUps.filter(Boolean).forEach((f) => question(`#### ${f}`))
    }
  }
  return (
    blocks
      .join('\n\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim() + '\n'
  )
}
