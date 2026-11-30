import { describe, expect, it } from 'vitest'
import {
  confirmPasswordError,
  emailError,
  newPasswordError,
  nuidError,
  requiredError,
  validEmailError,
} from './form-rules'

describe('form rules', () => {
  it('asks for a Northeastern email', () => {
    const message = 'Enter your Northeastern email (@northeastern.edu).'
    expect(emailError('')).toBe(message)
    expect(emailError('nope')).toBe(message)
    expect(emailError('a@gmail.com')).toBe(message)
    expect(emailError(' A@Northeastern.EDU ')).toBeUndefined()
  })

  it('wants a 9-digit NUID', () => {
    expect(nuidError('')).toBe('Enter your NUID.')
    expect(nuidError('12345')).toBe('Your NUID is 9 digits.')
    expect(nuidError('12345678a')).toBe('Your NUID is 9 digits.')
    expect(nuidError('002285124')).toBeUndefined()
  })

  it('checks a new password and its confirmation', () => {
    expect(newPasswordError('')).toBe('Choose a password.')
    expect(newPasswordError('ab!1234')).toBe('Use at least 8 characters.')
    expect(newPasswordError('abcd1234')).toBeUndefined()
    expect(confirmPasswordError('', 'secret1')).toBe('Confirm your password.')
    expect(confirmPasswordError('secret2', 'secret1')).toBe(
      'Passwords don’t match.'
    )
    expect(confirmPasswordError('secret1', 'secret1')).toBeUndefined()
  })

  it('checks any valid email for password resets', () => {
    expect(validEmailError('')).toBe('Enter a valid email.')
    expect(validEmailError('nope')).toBe('Enter a valid email.')
    expect(validEmailError('a@gmail.com')).toBeUndefined()
  })

  it('requires a value', () => {
    expect(requiredError('  ', 'Enter your name.')).toBe('Enter your name.')
    expect(requiredError('Ava', 'Enter your name.')).toBeUndefined()
  })
})
