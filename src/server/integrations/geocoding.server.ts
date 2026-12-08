import '@tanstack/react-start/server-only'
import { z } from 'zod'
import { requestGeoapify } from './geocoding-geoapify.server'
import { requestPhoton } from './geocoding-photon.server'
import type {
  GeocodingRequest,
  LocationFeature,
} from '#/features/jobs/job-locations.types'

export { GeocodingUnavailableError } from './geocoding-http.server'

export type GeocodingProviderName = 'photon' | 'geoapify'
export interface GeocodingProvider {
  /** Which adapter answers; also selects the attribution shown to users. */
  name: GeocodingProviderName
  /** Non-secret identity for cache keys and the shared request gate. Never contains an API key. */
  identity: string
  /** Minimum spacing between requests to this provider, shared by all app processes. */
  requestIntervalMs: number
  lookup: (
    request: GeocodingRequest,
    language: 'default' | 'en',
  ) => Promise<Array<LocationFeature>>
}

const publicPhotonHost = 'photon.komoot.io'
const providerNameSchema = z.enum(['photon', 'geoapify'])
const configSchema = z
  .object({
    GEOCODING_ENABLED: z.enum(['true', 'false']).default('true'),
    GEOCODING_PROVIDER: providerNameSchema.default('photon'),
    GEOCODING_FALLBACK_PROVIDER: z
      .enum(['none', ...providerNameSchema.options])
      .default('none'),
    GEOCODING_BASE_URL: z
      .url()
      .refine((value) => {
        const url = new URL(value)
        return (
          ['https:', 'http:'].includes(url.protocol) &&
          !url.username &&
          !url.password &&
          !url.search &&
          !url.hash
        )
      })
      .default(`https://${publicPhotonHost}`),
    GEOAPIFY_API_KEY: z
      .string()
      .regex(/^[A-Za-z0-9_-]{16,128}$/)
      .optional(),
  })
  .refine(
    (config) =>
      config.GEOCODING_FALLBACK_PROVIDER !== config.GEOCODING_PROVIDER,
    { path: ['GEOCODING_FALLBACK_PROVIDER'] },
  )
  .refine(
    (config) =>
      Boolean(config.GEOAPIFY_API_KEY) ||
      (config.GEOCODING_PROVIDER !== 'geoapify' &&
        config.GEOCODING_FALLBACK_PROVIDER !== 'geoapify'),
    { path: ['GEOAPIFY_API_KEY'] },
  )
type GeocodingConfig = z.infer<typeof configSchema>

function photonProvider(baseUrl: string): GeocodingProvider {
  const origin = baseUrl.replace(/\/$/, '')
  return {
    name: 'photon',
    // The origin alone keeps cache entries written before provider selection valid.
    identity: origin,
    // The public demo server asks for about one request per second. Our own
    // private instance needs no spacing.
    requestIntervalMs: new URL(origin).hostname === publicPhotonHost ? 1100 : 0,
    lookup: (request, language) => requestPhoton(origin, request, language),
  }
}
function geoapifyProvider(apiKey: string): GeocodingProvider {
  return {
    name: 'geoapify',
    identity: 'geoapify:v1',
    // The free plan allows 5 requests per second.
    requestIntervalMs: 250,
    lookup: (request, language) => requestGeoapify(apiKey, request, language),
  }
}
function createProvider(name: GeocodingProviderName, config: GeocodingConfig) {
  if (name === 'photon') return photonProvider(config.GEOCODING_BASE_URL)
  // The schema guarantees a key whenever Geoapify is selected.
  return config.GEOAPIFY_API_KEY
    ? geoapifyProvider(config.GEOAPIFY_API_KEY)
    : null
}

let reportedInvalidConfiguration = false
/**
 * Reads the provider order from the environment on each lookup. The fallback
 * answers only when the main provider returned nothing at all. Invalid
 * settings turn address search off instead of breaking job pages; only the
 * names of the invalid settings are logged, never their values.
 */
export function geocodingConfiguration(): {
  enabled: boolean
  providers: Array<GeocodingProvider>
} {
  // Compose passes unset optional settings as empty strings.
  const read = (name: string) => process.env[name] || undefined
  const parsed = configSchema.safeParse({
    GEOCODING_ENABLED: read('GEOCODING_ENABLED'),
    GEOCODING_PROVIDER: read('GEOCODING_PROVIDER'),
    GEOCODING_FALLBACK_PROVIDER: read('GEOCODING_FALLBACK_PROVIDER'),
    GEOCODING_BASE_URL: read('GEOCODING_BASE_URL'),
    GEOAPIFY_API_KEY: read('GEOAPIFY_API_KEY'),
  })
  if (!parsed.success) {
    if (!reportedInvalidConfiguration) {
      reportedInvalidConfiguration = true
      const settings = parsed.error.issues.map((issue) => issue.path.join('.'))
      console.error(
        `Address search is off because these geocoding settings are invalid: ${[...new Set(settings)].join(', ')}`,
      )
    }
    return { enabled: false, providers: [] }
  }
  const config = parsed.data
  const names: Array<GeocodingProviderName> = [config.GEOCODING_PROVIDER]
  if (config.GEOCODING_FALLBACK_PROVIDER !== 'none')
    names.push(config.GEOCODING_FALLBACK_PROVIDER)
  return {
    enabled: config.GEOCODING_ENABLED === 'true',
    providers: names
      .map((name) => createProvider(name, config))
      .filter((provider) => provider !== null),
  }
}
