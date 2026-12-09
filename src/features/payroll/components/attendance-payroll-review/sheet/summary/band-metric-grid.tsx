import { cn } from 'cn'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { GpsZoneVisitsPopover } from '#/features/gps/components/gps-zone-visits-popover'
import type { EmployeeGpsZoneVisit } from '#/features/gps/gps-visit.types'
import type { AttendancePayrollBreakdown } from '#/features/payroll/attendance-payroll.types'
import { premiumLabel } from '#/features/payroll/rates/payroll-rates.rules'
import type { RateRules } from '#/features/payroll/rates/payroll-rates.rules'
import { BandMetricTile } from './band-metric-tile'

/** The GPS tile only appears when the scope has GPS time, earnings, pending conflicts or visits. */
function hasGpsActivity(
  breakdown: AttendancePayrollBreakdown,
  gpsVisits: readonly EmployeeGpsZoneVisit[],
): boolean {
  return (
    breakdown.gpsSeconds > 0 ||
    breakdown.gpsAmountMinor > 0 ||
    (breakdown.pendingGpsSeconds ?? 0) > 0 ||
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
  const pendingGpsSeconds = breakdown.pendingGpsSeconds ?? 0

  return (
    // One panel with hairline dividers (the 1px gap shows the border colour between tiles).
    <div
      className={cn(
        'grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border',
        showGps ? 'sm:grid-cols-5' : 'sm:grid-cols-4',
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
        <BandMetricTile
          label="GPS"
          // The fifth tile spans the row on phones so the panel has no empty corner.
          className="col-span-2 sm:col-span-1"
          rateLabel={premiumLabel(rates.gpsPercent)}
          amountMinor={premiumAmount(breakdown.gpsAmountMinor)}
          seconds={breakdown.gpsSeconds}
          footer={
            gpsVisits.length > 0 ? (
              <GpsZoneVisitsPopover
                visits={gpsVisits}
                compact
                align="end"
                label={
                  pendingGpsSeconds > 0
                    ? `გადასამოწმ. ${formatWorkedTime(pendingGpsSeconds)}`
                    : `ვიზიტები (${gpsVisits.length})`
                }
                className="mt-1 self-start"
              />
            ) : null
          }
        />
      ) : null}
    </div>
  )
}
