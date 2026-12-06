import { cn } from 'cn'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { GpsZoneVisitsPopover } from '#/features/gps/components/gps-zone-visits-popover'
import type { EmployeeGpsZoneVisit } from '#/features/gps/gps-visit.types'
import type { AttendancePayrollBreakdown } from '#/features/payroll/attendance-payroll.types'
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
}: {
  breakdown: AttendancePayrollBreakdown
  gpsVisits: readonly EmployeeGpsZoneVisit[]
  /** Premium band amounts are meaningless without a salary term, so they render as "-". */
  hasSalary: boolean
}) {
  const showGps = hasGpsActivity(breakdown, gpsVisits)
  const premiumAmount = (amountMinor: number) =>
    hasSalary ? amountMinor : null
  const pendingGpsSeconds = breakdown.pendingGpsSeconds ?? 0

  return (
    <div
      className={cn(
        'grid grid-cols-2 gap-2',
        showGps ? 'sm:grid-cols-5' : 'sm:grid-cols-4',
      )}
    >
      <BandMetricTile
        label="სტანდარტული"
        rateLabel="1.0x"
        amountMinor={breakdown.standardAmountMinor}
        seconds={breakdown.standardSeconds}
        needsConfirmation={breakdown.fixedBaseNeedsConfirmation}
      />
      <BandMetricTile
        label="საღამო"
        rateLabel="+10%"
        amountMinor={premiumAmount(breakdown.eveningAmountMinor)}
        seconds={breakdown.eveningSeconds}
      />
      <BandMetricTile
        label="ღამე"
        rateLabel="+30%"
        amountMinor={premiumAmount(breakdown.nightAmountMinor)}
        seconds={breakdown.nightSeconds}
      />
      <BandMetricTile
        label="დასვენების დღე"
        rateLabel="+30%"
        amountMinor={premiumAmount(breakdown.restDayAmountMinor)}
        seconds={breakdown.restDaySeconds}
      />
      {showGps ? (
        <BandMetricTile
          label="GPS"
          rateLabel="+30%"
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
                className="mt-1"
              />
            ) : null
          }
        />
      ) : null}
    </div>
  )
}
