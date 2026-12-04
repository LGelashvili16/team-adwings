import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { GpsZoneVisitsPopover } from '#/features/gps/components/gps-zone-visits-popover'
import type { EmployeeGpsZoneVisit } from '#/features/gps/gps-visit.types'
import type { AttendancePayrollItem } from '#/features/payroll/attendance-payroll.types'
import { formatTimeRange } from './review-item.presentation'

/** Confirmed GPS zone interval for GPS earnings and conflicts, with the overlapping manual sessions for conflicts. */
export function GpsZoneDetails({
  item,
  dayGpsVisits,
  timezone,
}: {
  item: AttendancePayrollItem
  dayGpsVisits: readonly EmployeeGpsZoneVisit[]
  timezone: string
}) {
  const { formula } = item
  const matchedVisits = formula.visitId
    ? dayGpsVisits.filter((visit) => visit.visitId === formula.visitId)
    : dayGpsVisits
  const overlappingSessions = formula.overlappingSessions ?? []
  // The visit popover compares against the first overlapping manual session.
  const firstOverlap = overlappingSessions.at(0)
  const overlapSeconds = formula.overlapSeconds ?? 0

  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-muted/25 p-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
          <span className="text-muted-foreground">GPS ზონა:</span>
          {formula.confirmedEntryAt ? (
            <span className="font-medium text-foreground">
              {formatTimeRange(
                formula.confirmedEntryAt,
                formula.confirmedExitAt,
                timezone,
              )}
            </span>
          ) : null}
          {formula.onSiteSeconds !== undefined ? (
            <span className="text-muted-foreground">
              ({formatWorkedTime(formula.onSiteSeconds)})
            </span>
          ) : null}
        </div>
        {matchedVisits.length > 0 ? (
          <GpsZoneVisitsPopover
            visits={matchedVisits}
            manualSession={
              firstOverlap
                ? {
                    startedAt: firstOverlap.startedAt,
                    endedAt: firstOverlap.endedAt,
                    timezone,
                  }
                : null
            }
            compact
            align="end"
            label="დეტალების ნახვა"
          />
        ) : null}
      </div>
      {item.itemKind === 'gps_conflict' && overlappingSessions.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground tabular-nums">
          <span>
            ხელით დასწრება:{' '}
            <strong className="font-medium text-foreground">
              {overlappingSessions
                .map((session) =>
                  formatTimeRange(session.startedAt, session.endedAt, timezone),
                )
                .join(', ')}
            </strong>
          </span>
          {overlapSeconds > 0 ? (
            <span>
              გადაკვეთა:{' '}
              <strong className="font-medium text-foreground">
                {formatWorkedTime(overlapSeconds)}
              </strong>
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

/**
 * Hourly earnings note when GPS time was moved out of manual attendance (so it
 * is not counted twice) or when the day has a GPS zone visit.
 */
export function HourlyGpsCarveNote({
  carvedGpsSeconds,
  dayGpsVisits,
}: {
  carvedGpsSeconds: number
  dayGpsVisits: readonly EmployeeGpsZoneVisit[]
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/25 px-2.5 py-2 text-xs">
      <span className="text-muted-foreground tabular-nums">
        {carvedGpsSeconds > 0
          ? `GPS ზონაზე გადატანილია: ${formatWorkedTime(carvedGpsSeconds)} (ორმაგი დათვლის გარეშე)`
          : 'ამ დღეს ფიქსირდება GPS ზონაში ვიზიტი'}
      </span>
      {dayGpsVisits.length > 0 ? (
        <GpsZoneVisitsPopover visits={dayGpsVisits} compact align="end" />
      ) : null}
    </div>
  )
}
