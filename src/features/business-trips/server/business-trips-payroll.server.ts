import '@tanstack/react-start/server-only'
import { memberDrives, tripDriveKey } from '../business-trips.rules'
import * as repository from './business-trips.repository.server'
import type { BusinessTripPayrollInput } from '#/features/payroll/attendance-payroll/evaluation.types'
import type { BusinessTripTransaction } from './business-trips.repository.server'

/**
 * Active business trips of the given employees touching a date range, shaped for payroll
 * (docs/business-trips/business-trips-tasks.md). Each person gets their own dates and the drives
 * that follow from the stops (decision 19), priced later with the month's salary and rules. Read
 * on every calculation, so an edited or cancelled trip reprices at once (decision 7). Caller owns
 * authorization and the transaction.
 */
export async function readBusinessTripsForPayrollBatch(
  tx: BusinessTripTransaction,
  employeeIds: readonly string[],
  startDate: string,
  endDate: string,
): Promise<Map<string, BusinessTripPayrollInput[]>> {
  const result = new Map<string, BusinessTripPayrollInput[]>()
  const memberships = await repository.readPayrollMemberships(
    tx,
    [...new Set(employeeIds)],
    startDate,
    endDate,
  )
  if (memberships.length === 0) return result
  const tripIds = [...new Set(memberships.map((row) => row.tripId))]
  // One after the other: a transaction's single client must not run two queries at once.
  const stops = await repository.readStopsOfTrips(tx, tripIds)
  const drives = await repository.readDrivesOfTrips(tx, tripIds)
  for (const membership of memberships) {
    const tripStops = stops.filter((stop) => stop.tripId === membership.tripId)
    const labelOf = (stopId: string | null) =>
      // A null end is the trip's start: the office (null) or its custom place's name.
      stopId === null
        ? membership.originLabel
        : (tripStops.find((stop) => stop.id === stopId)?.label ?? null)
    const stored = new Map(
      drives
        .filter((drive) => drive.tripId === membership.tripId)
        .map((drive) => [
          tripDriveKey(drive.fromStopId, drive.toStopId),
          drive,
        ]),
    )
    const input: BusinessTripPayrollInput = {
      tripId: membership.tripId,
      title: membership.title,
      startDate: membership.startDate,
      endDate: membership.endDate,
      dailyAllowanceMinor: membership.dailyAllowanceMinor,
      // Every needed drive is routed when the trip is saved; one missing would be a defect, and
      // it is left out rather than guessed.
      drives: memberDrives(tripStops, membership).flatMap((plan) => {
        const drive = stored.get(tripDriveKey(plan.fromStopId, plan.toStopId))
        return drive
          ? [
              {
                date: plan.date,
                fromLabel: labelOf(plan.fromStopId),
                toLabel: labelOf(plan.toStopId),
                meters: drive.routeMeters,
                seconds: drive.routeSeconds,
                source: drive.routeSource,
              },
            ]
          : []
      }),
    }
    const bucket = result.get(membership.employeeId) ?? []
    bucket.push(input)
    result.set(membership.employeeId, bucket)
  }
  return result
}
