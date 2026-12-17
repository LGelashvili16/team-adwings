import '@tanstack/react-start/server-only'
import {
  geoapifyRoutingKey,
  requestGeoapifyRoute,
} from './routing-geoapify.server'
import { osrmRoutingBaseUrl, requestOsrmRoute } from './routing-osrm.server'
import type { TravelRouteProvider } from '#/db/schema/gps/gps-travel.schema'
import type { TravelPoint, TravelRoute } from '#/features/gps/gps-travel.rules'

export type RoutingProvider = {
  name: TravelRouteProvider
  request: (from: TravelPoint, to: TravelPoint) => Promise<TravelRoute>
}

/**
 * Routing providers in the order they are asked (docs/operations/osrm-routing.md): our own OSRM server first
 * (no key, no daily limit), then Geoapify with the address search's key. Each is used only when
 * configured; with neither, the list is empty and payroll plans legs from the straight line and
 * the city and highway speeds.
 */
export function travelRouteProviders(): RoutingProvider[] {
  const providers: RoutingProvider[] = []
  const osrmUrl = osrmRoutingBaseUrl()
  if (osrmUrl)
    providers.push({
      name: 'osrm',
      request: (from, to) => requestOsrmRoute(osrmUrl, from, to),
    })
  const geoapifyKey = geoapifyRoutingKey()
  if (geoapifyKey)
    providers.push({
      name: 'geoapify',
      request: (from, to) => requestGeoapifyRoute(geoapifyKey, from, to),
    })
  return providers
}

/**
 * The first route any provider gives, with the provider that answered, or null when none did.
 * A provider that is down, times out or finds no route is skipped; its error is not logged
 * because the request carries coordinates of employees' trips.
 */
export async function requestTravelRoute(
  providers: readonly RoutingProvider[],
  from: TravelPoint,
  to: TravelPoint,
): Promise<{ provider: TravelRouteProvider; route: TravelRoute } | null> {
  for (const provider of providers) {
    const route = await provider.request(from, to).catch(() => null)
    if (route) return { provider: provider.name, route }
  }
  return null
}
