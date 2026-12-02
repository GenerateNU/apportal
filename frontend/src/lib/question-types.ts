import type { QuestionType } from '@/lib/api/types'

export function takesLink(type?: QuestionType) {
  return type === 'url' || type === 'url_or_file'
}

export function takesFile(type?: QuestionType) {
  return type === 'file' || type === 'url_or_file'
}

export function isLinkOrFile(type?: QuestionType) {
  return takesLink(type) || takesFile(type)
}
