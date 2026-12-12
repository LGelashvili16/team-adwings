import { describe, expect, it } from 'vitest'
import {
  isTransientRequestError,
  retryTransientRequest,
} from './transient-request-error'

describe('transient request errors', () => {
  it('treats unreachable servers and gateway failures as transient', () => {
    expect(isTransientRequestError(new TypeError('Failed to fetch'))).toBe(true)
    expect(isTransientRequestError({ status: 502 })).toBe(true)
    expect(isTransientRequestError({ status: 503 })).toBe(true)
  })

  it('never retries authorization, validation or business failures', () => {
    expect(
      isTransientRequestError(new Error('გთხოვთ, გაიაროთ ავტორიზაცია.')),
    ).toBe(false)
    expect(isTransientRequestError({ status: 401 })).toBe(false)
    expect(isTransientRequestError({ status: 403 })).toBe(false)
    expect(isTransientRequestError(undefined)).toBe(false)
  })

  it('bounds retries of transient failures', () => {
    const offline = new TypeError('Failed to fetch')
    expect(retryTransientRequest(0, offline)).toBe(true)
    expect(retryTransientRequest(1, offline)).toBe(true)
    expect(retryTransientRequest(2, offline)).toBe(false)
    expect(retryTransientRequest(0, { status: 403 })).toBe(false)
  })
})
