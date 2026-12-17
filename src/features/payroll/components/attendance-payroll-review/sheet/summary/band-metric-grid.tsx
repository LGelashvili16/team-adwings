import { cn } from 'cn'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { GpsZoneVisitsPopover } from '#/features/gps/components/gps-zone-visits-popover'
import type { EmployeeGpsZoneVisit } from '#/features/gps/gps-visit.types'
import type { AttendancePayrollBreakdown } from '#/features/payroll/attendance-payroll.types'
import { premiumLabel } from '#/features/payroll/rates/payroll-rates.rules'
import type { RateRules } from '#/features/payroll/rates/payroll-rates.rules'
import { formatSalary } from '#/features/payroll/salary.presentation'
import { BandMetricTile } from './band-metric-tile'

/** The GPS tile only appears when the scope has approved or waiting GPS time, or visits. */
function hasGpsActivity(
  breakdown: AttendancePayrollBreakdown,
  gpsVisits: readonly EmployeeGpsZoneVisit[],
): boolean {
  return (
    breakdown.gpsSeconds > 0 ||
    breakdown.gpsAmountMinor > 0 ||
    breakdown.pendingGpsSeconds > 0 ||
    gpsVisits.length > 0
  )
}

export function BandMetricGrid({
  breakdown,
  gpsVisits,
  hasSalary,
  rates,
  restDayPercent,
}: {
  breakdown: AttendancePayrollBreakdown
  gpsVisits: readonly EmployeeGpsZoneVisit[]
  rates: RateRules
  /** Fixed salaries show the rest-day bonus rate, hourly pay the rest-day premium. */
  restDayPercent: number
  /** Premium band amounts are meaningless without a salary term, so they render as "-". */
  hasSalary: boolean
}) {
  const showGps = hasGpsActivity(breakdown, gpsVisits)
  const premiumAmount = (amountMinor: number) =>
    hasSalary ? amountMinor : null

  return (
    // One panel with hairline dividers (the 1px gap shows the border colour between tiles).
    <div
      className={cn(
        'grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border',
        // Five tiles need the sheet's full 768px width (md); below that the GPS tile spans a row.
        showGps ? 'md:grid-cols-5' : 'sm:grid-cols-4',
      )}
    >
      <BandMetricTile
        label="სტანდარტული"
        rateLabel={premiumLabel(100)}
        amountMinor={breakdown.standardAmountMinor}
        seconds={breakdown.standardSeconds}
        needsConfirmation={breakdown.fixedBaseNeedsConfirmation}
      />
      <BandMetricTile
        label="საღამო"
        rateLabel={premiumLabel(rates.eveningPercent)}
        amountMinor={premiumAmount(breakdown.eveningAmountMinor)}
        seconds={breakdown.eveningSeconds}
      />
      <BandMetricTile
        label="ღამე"
        rateLabel={premiumLabel(rates.nightPercent)}
        amountMinor={premiumAmount(breakdown.nightAmountMinor)}
        seconds={breakdown.nightSeconds}
      />
      <BandMetricTile
        label="დასვენების დღე"
        rateLabel={premiumLabel(restDayPercent)}
        amountMinor={premiumAmount(breakdown.restDayAmountMinor)}
        seconds={breakdown.restDaySeconds}
      />
      {showGps ? (
        // Approved GPS is part of the total; waiting GPS is named below it as outside the total.
        <BandMetricTile
          label="GPS"
          // The fifth tile spans the row below md so the panel has no empty corner.
          className="col-span-2 md:col-span-1"
          rateLabel="დადასტურებული"
          amountMinor={premiumAmount(breakdown.gpsAmountMinor)}
          seconds={breakdown.gpsSeconds}
          footer={
            breakdown.gpsWaitingCount > 0 || gpsVisits.length > 0 ? (
              <div className="mt-1 flex flex-col items-start gap-1">
                {breakdown.gpsWaitingCount > 0 ? (
                  <span className="text-caption">
                    მოლოდინში ({breakdown.gpsWaitingCount}):{' '}
                    {hasSalary
                      ? formatSalary({
                          amountMinor: breakdown.pendingGpsAmountMinor,
                        })
                      : formatWorkedTime(breakdown.pendingGpsSeconds)}
                  </span>
                ) : null}
                {gpsVisits.length > 0 ? (
                  // The trigger adds the visit count itself.
                  <GpsZoneVisitsPopover
                    visits={gpsVisits}
                    compact
                    align="end"
                    label="ვიზიტები"
                  />
                ) : null}
              </div>
            ) : null
          }
        />
      ) : null}
    </div>
  )
}
