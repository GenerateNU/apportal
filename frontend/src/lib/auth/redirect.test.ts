import { describe, expect, it } from 'vitest'
import { isApplyPath, safeRedirect, withRedirect } from './redirect'

describe('safeRedirect', () => {
  it('keeps same-site paths and drops anything else', () => {
    expect(safeRedirect('/apply/c1/r1')).toBe('/apply/c1/r1')
    expect(safeRedirect(null)).toBe('/')
    expect(safeRedirect('')).toBe('/')
    expect(safeRedirect('https://evil.example')).toBe('/')
    expect(safeRedirect('//evil.example')).toBe('/')
  })
})

describe('isApplyPath', () => {
  it('knows the apply links', () => {
    expect(isApplyPath('/apply/c1/r1')).toBe(true)
    expect(isApplyPath('/applicant/applications/new')).toBe(true)
    expect(isApplyPath('/applicant/applications')).toBe(false)
    expect(isApplyPath('/')).toBe(false)
  })
})

describe('withRedirect', () => {
  it('carries the destination, or nothing for home', () => {
    expect(withRedirect('/signup', '/apply/c1/r1')).toBe(
      '/signup?redirectTo=%2Fapply%2Fc1%2Fr1'
    )
    expect(withRedirect('/signup', '/')).toBe('/signup')
  })
})
