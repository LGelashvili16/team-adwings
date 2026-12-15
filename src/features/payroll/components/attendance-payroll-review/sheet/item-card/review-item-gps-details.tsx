import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { GpsZoneVisitsPopover } from '#/features/gps/components/gps-zone-visits-popover'
import type { EmployeeGpsZoneVisit } from '#/features/gps/gps-visit.types'
import { isCountedGpsItem } from '#/features/payroll/attendance-payroll/gps-counted.rules'
import type { AttendancePayrollItem } from '#/features/payroll/attendance-payroll.types'
import { formatTimeRange } from './review-item.presentation'

/** Confirmed GPS zone interval of a GPS item, with the clock-in sessions that share its time. */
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
  // The visit popover compares against the first overlapping clock-in session.
  const firstOverlap = overlappingSessions.at(0)
  const overlapSeconds = formula.overlapSeconds ?? 0
  const sharedGpsSeconds = formula.sharedGpsSeconds ?? 0
  const sharedGpsVisits = formula.sharedGpsVisits ?? []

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
      {sharedGpsSeconds > 0 ? (
        // Overlapping zones pay a person's time once; the earlier visit pays the shared part.
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground tabular-nums">
          <span>
            სხვა GPS ვიზიტთან საერთო დრო:{' '}
            <strong className="font-medium text-foreground">
              {formatWorkedTime(sharedGpsSeconds)}
            </strong>
          </span>
          {sharedGpsVisits.length > 0 ? (
            <span>
              ანაზღაურდება ვიზიტით:{' '}
              <strong className="font-medium text-foreground">
                {sharedGpsVisits.map((visit) => visit.jobTitle).join(', ')}
              </strong>
            </span>
          ) : null}
        </div>
      ) : null}
      {overlappingSessions.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground tabular-nums">
          <span>
            ღილაკით დასწრება:{' '}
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
              {isCountedGpsItem(item) ? 'GPS-მა ჩაანაცვლა' : 'ჩანაცვლდება'}:{' '}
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
 * Notes on an hourly earning that the day also has GPS zone time. Once a GPS item is approved,
 * the clock-in seconds it took over are named so reviewers see why the hours dropped.
 */
export function HourlyGpsVisitNote({
  dayGpsVisits,
  carvedGpsSeconds,
}: {
  dayGpsVisits: readonly EmployeeGpsZoneVisit[]
  carvedGpsSeconds: number
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/25 px-2.5 py-2 text-xs">
      <span className="text-muted-foreground">
        {carvedGpsSeconds > 0 ? (
          <>
            დადასტურებულმა GPS-მა ჩაანაცვლა{' '}
            <strong className="font-medium text-foreground tabular-nums">
              {formatWorkedTime(carvedGpsSeconds)}
            </strong>{' '}
            ღილაკით დასწრების დრო.
          </>
        ) : (
          'ამ დღეს ფიქსირდება GPS ზონაში ვიზიტი. GPS დრო დადასტურებამდე ცალკე ითვლება.'
        )}
      </span>
      <GpsZoneVisitsPopover visits={dayGpsVisits} compact align="end" />
    </div>
  )
}
