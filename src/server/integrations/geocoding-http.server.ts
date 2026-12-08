import '@tanstack/react-start/server-only'
import type { z } from 'zod'

/** Search area around Georgia sent to every provider; results are filtered to Georgia again afterwards. */
export const georgiaSearchBounds = {
  west: 39.9,
  south: 41,
  east: 46.8,
  north: 43.7,
} as const

/**
 * `providerFailure` marks failures that mean the provider itself is down or
 * overloaded (timeout, network error, 429/5xx), as opposed to one bad response.
 * Callers use it to pause further requests instead of waiting on every timeout.
 */
export class GeocodingUnavailableError extends Error {
  constructor(readonly providerFailure = false) {
    super('Geocoding unavailable')
  }
}

async function readBoundedJson(response: Response): Promise<unknown> {
  if (!response.body) throw new GeocodingUnavailableError()
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let body = ''
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 256_000) {
        await reader.cancel()
        throw new GeocodingUnavailableError()
      }
      body += decoder.decode(value, { stream: true })
    }
    return JSON.parse(body + decoder.decode())
  } finally {
    reader.releaseLock()
  }
}

/**
 * One bounded request to a geocoding provider. The URL may carry an API key,
 * so it is never logged or included in an error. Errors are reduced to
 * `GeocodingUnavailableError` so no provider detail reaches the user.
 */
export async function fetchGeocodingJson<TOutput>(
  url: URL,
  schema: z.ZodType<TOutput>,
): Promise<TOutput> {
  let response: Response
  try {
    response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'team-adwings/1.0 (company job map geocoding)',
      },
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
    })
  } catch {
    // Timeout or network failure: the provider did not answer at all.
    throw new GeocodingUnavailableError(true)
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined)
    throw new GeocodingUnavailableError(
      response.status === 429 || response.status >= 500,
    )
  }
  try {
    return schema.parse(await readBoundedJson(response))
  } catch (error) {
    // The timeout signal also covers reading the body; a stalled body is a provider failure.
    const timedOut =
      error instanceof DOMException &&
      (error.name === 'TimeoutError' || error.name === 'AbortError')
    throw new GeocodingUnavailableError(timedOut)
  }
}
