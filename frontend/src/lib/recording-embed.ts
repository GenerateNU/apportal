export type RecordingEmbed = { kind: 'iframe' | 'video'; src: string }

const VIDEO_FILE = /\.(mp4|webm|mov|m4v|ogg)$/i

export function recordingEmbed(raw: string): RecordingEmbed | null {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  if (url.protocol !== 'https:') return null
  const host = url.hostname.replace(/^www\./, '')
  const parts = url.pathname.split('/').filter(Boolean)
  const frame = (src: string): RecordingEmbed => ({ kind: 'iframe', src })

  if (host === 'youtube.com' && url.searchParams.get('v')) {
    return frame(`https://www.youtube.com/embed/${url.searchParams.get('v')}`)
  }
  if (host === 'youtu.be' && parts[0]) {
    return frame(`https://www.youtube.com/embed/${parts[0]}`)
  }
  if (host === 'vimeo.com' && /^\d+$/.test(parts[0] ?? '')) {
    return frame(`https://player.vimeo.com/video/${parts[0]}`)
  }
  if (host === 'loom.com' && parts[0] === 'share' && parts[1]) {
    return frame(`https://www.loom.com/embed/${parts[1]}`)
  }
  if (host === 'drive.google.com' && parts[0] === 'file' && parts[1] === 'd') {
    return frame(`https://drive.google.com/file/d/${parts[2]}/preview`)
  }
  if (host.endsWith('.sharepoint.com')) return frame(url.href)
  if (VIDEO_FILE.test(url.pathname)) return { kind: 'video', src: url.href }
  return null
}
