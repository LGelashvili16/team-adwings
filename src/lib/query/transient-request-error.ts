import { z } from 'zod'

const statusSchema = z.object({ status: z.number() })

/**
 * True when a read failed for a reason that a later attempt can fix: the browser
 * could not reach the server (`fetch` rejects with a TypeError, for example while a
 * phone or laptop wakes up and its network is not ready yet) or a gateway answered
 * with a 5xx status. Authorization, validation and business failures are permanent
 * for the same input and are never treated as transient.
 */
export function isTransientRequestError(error: unknown) {
  if (error instanceof TypeError) return true
  const parsed = statusSchema.safeParse(error)
  return parsed.success && parsed.data.status >= 500
}

const maxTransientRetries = 2

/** TanStack Query `retry` callback for idempotent reads: bounded, and only for transient failures. */
export function retryTransientRequest(failureCount: number, error: unknown) {
  return failureCount < maxTransientRetries && isTransientRequestError(error)
}
