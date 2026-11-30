const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const NORTHEASTERN = '@northeastern.edu'
export const MIN_PASSWORD = 8

export function emailError(value: string) {
  const v = value.trim()
  if (!v || !EMAIL.test(v) || !v.toLowerCase().endsWith(NORTHEASTERN)) {
    return `Enter your Northeastern email (${NORTHEASTERN}).`
  }
  return undefined
}

export function validEmailError(value: string) {
  return EMAIL.test(value.trim()) ? undefined : 'Enter a valid email.'
}

export function requiredError(value: string, message: string) {
  return value.trim() ? undefined : message
}

export function nuidError(value: string) {
  const v = value.trim()
  if (!v) return 'Enter your NUID.'
  return /^\d{9}$/.test(v) ? undefined : 'Your NUID is 9 digits.'
}

export function newPasswordError(value: string) {
  if (!value) return 'Choose a password.'
  return value.length < MIN_PASSWORD
    ? `Use at least ${MIN_PASSWORD} characters.`
    : undefined
}

export function confirmPasswordError(value: string, password: string) {
  if (!value) return 'Confirm your password.'
  return value === password ? undefined : 'Passwords don’t match.'
}
