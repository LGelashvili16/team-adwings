import { queryOptions } from '@tanstack/react-query'
import {
  getGpsHistory,
  getGpsLowBatteryDevices,
  getGpsMapDevices,
  getOwnJobGpsLowBatteryDevices,
} from './gps.functions'
import { gpsTodayInTbilisi } from './gps.schemas'
import type { GpsHistorySearch } from './gps.schemas'

export const gpsKey = (actorId: string) => ['gps', actorId] as const

export const gpsMapQuery = (
  actorId: string,
  q: string,
  includeDisabled = false,
) =>
  queryOptions({
    queryKey: [...gpsKey(actorId), 'map', q, includeDisabled],
    queryFn: () => getGpsMapDevices({ data: { q, includeDisabled } }),
  })
export type GpsMapDevice = Awaited<
  ReturnType<typeof getGpsMapDevices>
>['devices'][number]
export type GpsDeviceRow = GpsMapDevice
export type GpsLocatedDevice = GpsMapDevice & {
  position: NonNullable<GpsMapDevice['position']>
}
export const hasGpsPosition = (
  device: GpsMapDevice,
): device is GpsLocatedDevice => device.position !== null

/**
 * One response holds the whole thinned route for the period, so the page never pages through
 * raw fixes. Only a period that includes today can still change, so only that one polls.
 */
export const gpsHistoryQuery = (
  actorId: string,
  deviceId: string,
  range: Pick<GpsHistorySearch, 'from' | 'to'>,
) =>
  queryOptions({
    queryKey: [
      ...gpsKey(actorId),
      'history',
      deviceId,
      range.from,
      range.to,
    ] as const,
    queryFn: () =>
      getGpsHistory({ data: { deviceId, from: range.from, to: range.to } }),
    refetchInterval: range.to >= gpsTodayInTbilisi() ? 30_000 : false,
  })
export type GpsHistory = NonNullable<Awaited<ReturnType<typeof getGpsHistory>>>

/** Battery levels change slowly; a 5-minute refresh keeps the dashboard current without polling the tracker table hard. */
export const gpsLowBatteryQuery = (actorId: string) =>
  queryOptions({
    queryKey: [...gpsKey(actorId), 'low-battery'] as const,
    queryFn: () => getGpsLowBatteryDevices(),
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  })
export type GpsLowBatteryDevices = Awaited<
  ReturnType<typeof getGpsLowBatteryDevices>
>
export type GpsLowBatteryDevice = GpsLowBatteryDevices['devices'][number]

/** Same cadence as the company list; scoped server-side to trackers on the actor's open jobs. */
export const gpsOwnJobLowBatteryQuery = (actorId: string) =>
  queryOptions({
    queryKey: [...gpsKey(actorId), 'own-job-low-battery'] as const,
    queryFn: () => getOwnJobGpsLowBatteryDevices(),
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  })
