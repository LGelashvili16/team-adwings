import '@tanstack/react-start/server-only'
import * as repository from './business-trips.repository.server'
import type { BusinessTripReader } from './business-trips.repository.server'
import type { BusinessTripRange } from '../business-trips.types'

/**
 * Small read-only checks other features run inside their own transactions: clock-in refuses a
 * trip day (decision 18) and leave approval refuses a day already on a trip (decision 12). Kept
 * apart from the trip service so those features do not load routing or payroll code.
 */

/** Shown to the employee whose clock-in is refused on a trip day. */
export const BUSINESS_TRIP_CLOCK_IN_MESSAGE =
  'დღეს მივლინებაში ხართ: სამუშაო საათები ავტომატურად ჩაითვლება.'

/** Shown to HR when an assisted clock-in is refused on a trip day. */
export const BUSINESS_TRIP_ASSISTED_CLOCK_IN_MESSAGE =
  'თანამშრომელი დღეს მივლინებაშია: მისი სამუშაო საათები ავტომატურად ჩაითვლება.'

/**
 * Days each employee spends on active trips inside the range, for the attendance pages
 * (decision 16): a trip day has no clock-in because it is paid as 8 hours, so attendance shows it
 * as a trip instead of a missing day. Employees without a trip in the range are absent from the map.
 */
export async function readBusinessTripDays(
  tx: BusinessTripReader,
  employeeIds: ReadonlyArray<string>,
  startDate: string,
  endDate: string,
) {
  const days = new Map<string, BusinessTripRange[]>()
  for (const {
    employeeId,
    ...range
  } of await repository.readTripRangesOfEmployees(
    tx,
    employeeIds,
    startDate,
    endDate,
  )) {
    days.set(employeeId, [...(days.get(employeeId) ?? []), range])
  }
  return days
}

export async function isUserOnBusinessTrip(
  tx: BusinessTripReader,
  userId: string,
  date: string,
) {
  return (await repository.readTripOfUserOn(tx, userId, date)) !== null
}

/** Title of an active trip of the account sharing a day with the range, or null. */
export async function businessTripTitleInRange(
  tx: BusinessTripReader,
  userId: string,
  startDate: string,
  endDate: string | null,
) {
  return (
    (
      await repository.findTripsOfUserInRange(tx, userId, startDate, endDate)
    ).at(0)?.title ?? null
  )
}
