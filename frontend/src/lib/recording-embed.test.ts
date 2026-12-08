import { describe, expect, it } from 'vitest'
import { recordingEmbed } from './recording-embed'

describe('recordingEmbed', () => {
  it.each([
    [
      'https://www.youtube.com/watch?v=abc123',
      'https://www.youtube.com/embed/abc123',
    ],
    ['https://youtu.be/abc123', 'https://www.youtube.com/embed/abc123'],
    ['https://vimeo.com/76979871', 'https://player.vimeo.com/video/76979871'],
    [
      'https://www.loom.com/share/0281766fa2d04bb788eaf19e65135184',
      'https://www.loom.com/embed/0281766fa2d04bb788eaf19e65135184',
    ],
    [
      'https://drive.google.com/file/d/1AbC/view?usp=sharing',
      'https://drive.google.com/file/d/1AbC/preview',
    ],
  ])('embeds %s', (url, src) => {
    expect(recordingEmbed(url)).toEqual({ kind: 'iframe', src })
  })

  it('uses a SharePoint embed link as is', () => {
    const url =
      'https://acme.sharepoint.com/sites/x/_layouts/15/embed.aspx?UniqueId=1234'
    expect(recordingEmbed(url)).toEqual({ kind: 'iframe', src: url })
  })

  it('tries a Teams recording share link in a frame', () => {
    const url =
      'https://acme-my.sharepoint.com/:v:/g/personal/leo_acme_com/EaBcD?e=xyz'
    expect(recordingEmbed(url)).toEqual({ kind: 'iframe', src: url })
  })

  it('plays a direct video file', () => {
    expect(recordingEmbed('https://cdn.example.com/a/rec.MP4?sig=1')).toEqual({
      kind: 'video',
      src: 'https://cdn.example.com/a/rec.MP4?sig=1',
    })
  })

  it.each([
    'https://northeastern.zoom.us/rec/share/abc',
    'https://docs.google.com/document/d/1/edit',
    'not a url',
    'javascript:alert(1)',
  ])('does not embed %s', (url) => {
    expect(recordingEmbed(url)).toBeNull()
  })
})
