import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { GpsZoneVisitsPopover } from '#/features/gps/components/gps-zone-visits-popover'
import { hourlyBandDetails } from '#/features/payroll/attendance-payroll.presentation'
import { formatMinutes } from '#/features/payroll/rates/payroll-rates.presentation'
import { premiumLabel } from '#/features/payroll/rates/payroll-rates.rules'
import type { RateRules } from '#/features/payroll/rates/payroll-rates.rules'
import type { LivePayrollRow } from '#/features/payroll/live-payroll.types'
import { AmountCell, CellNote, TwoLineHeader } from './column-cells'
import { livePayrollColumnHelper } from './live-payroll-columns.types'

/** Premium bands have no meaningful amount without a salary term. */
const premiumAmount = (row: LivePayrollRow, amountMinor: number) =>
  row.salaryKind !== null ? amountMinor : null

/** The GPS column appears only when some visible employee has GPS time, pay, pending conflicts or visits. */
export function hasGpsActivity(rows: readonly LivePayrollRow[]) {
  return rows.some(
    ({ breakdown, gpsVisits }) =>
      breakdown.gpsSeconds > 0 ||
      breakdown.gpsAmountMinor > 0 ||
      (breakdown.pendingGpsSeconds ?? 0) > 0 ||
      (gpsVisits?.length ?? 0) > 0,
  )
}

function ShiftFulfillmentNote({ row }: { row: LivePayrollRow }) {
  const { fulfilledShiftDays, scheduledShiftDays } = row.breakdown
  if (row.salaryKind === null || scheduledShiftDays === 0) return null
  return (
    <CellNote>
      სრული ცვლა: {fulfilledShiftDays}/{scheduledShiftDays}
    </CellNote>
  )
}

function GpsCell({ row }: { row: LivePayrollRow }) {
  const { breakdown } = row
  const pendingSeconds = breakdown.pendingGpsSeconds ?? 0
  const visits = row.gpsVisits ?? []
  return (
    <AmountCell
      amountMinor={premiumAmount(row, breakdown.gpsAmountMinor)}
      seconds={breakdown.gpsSeconds}
      gapClassName="gap-1"
    >
      {visits.length > 0 ? (
        <GpsZoneVisitsPopover
          visits={visits}
          compact
          align="end"
          label={
            pendingSeconds > 0
              ? `გადასამოწმ. ${formatWorkedTime(pendingSeconds)}`
              : undefined
          }
        />
      ) : null}
    </AmountCell>
  )
}

/** Rest-day pay differs by salary type; show both only when they differ. */
function restDaySubtitle(rates: RateRules) {
  const hourly = premiumLabel(rates.hourlyRestDayPercent)
  const fixed = premiumLabel(rates.fixedRestDayBonusPercent)
  return hourly === fixed ? hourly : `საათ. ${hourly} · ფიქს. ${fixed}`
}

/**
 * Day-part columns that replace the single salary column when details are on. Together they add
 * up to the salary plus the automatic rest-day bonus, so the manual lines and total still follow.
 */
export function buildDayPartColumns({
  rates,
  showGps,
}: {
  rates: RateRules
  showGps: boolean
}) {
  const bands = hourlyBandDetails(rates)
  const columns = [
    livePayrollColumnHelper.display({
      id: 'standard',
      header: () => (
        <TwoLineHeader
          title="სტანდარტული"
          subtitle={`${bands.daytime.window} · ${bands.daytime.rateLabel}`}
        />
      ),
      cell: ({ row: { original: row } }) => (
        <AmountCell
          amountMinor={row.breakdown.standardAmountMinor}
          seconds={row.breakdown.standardSeconds}
          emptyLabel={
            row.breakdown.fixedBaseNeedsConfirmation
              ? 'გადასამოწმებელია'
              : undefined
          }
        >
          <ShiftFulfillmentNote row={row} />
        </AmountCell>
      ),
    }),
    livePayrollColumnHelper.display({
      id: 'evening',
      header: () => (
        <TwoLineHeader
          title={`საღამო (${bands.evening.rateLabel})`}
          subtitle={bands.evening.window}
        />
      ),
      cell: ({ row: { original: row } }) => (
        <AmountCell
          amountMinor={premiumAmount(row, row.breakdown.eveningAmountMinor)}
          seconds={row.breakdown.eveningSeconds}
        />
      ),
    }),
    livePayrollColumnHelper.display({
      id: 'night',
      header: () => (
        <TwoLineHeader
          title={`ღამე (${bands.night.rateLabel})`}
          subtitle={bands.night.window}
        />
      ),
      cell: ({ row: { original: row } }) => (
        <AmountCell
          amountMinor={premiumAmount(row, row.breakdown.nightAmountMinor)}
          seconds={row.breakdown.nightSeconds}
        />
      ),
    }),
    livePayrollColumnHelper.display({
      id: 'restDay',
      header: () => (
        <TwoLineHeader
          title="დასვენების დღე"
          subtitle={restDaySubtitle(rates)}
        />
      ),
      cell: ({ row: { original: row } }) => (
        <AmountCell
          amountMinor={premiumAmount(row, row.breakdown.restDayAmountMinor)}
          seconds={row.breakdown.restDaySeconds}
        >
          {row.salaryKind === 'monthly' && !row.autoRestDayBonusEnabled ? (
            <CellNote>ბონუსი გამორთ.</CellNote>
          ) : null}
          {!row.restDayClockInAllowed ? (
            <CellNote>შესვლა გამორთ.</CellNote>
          ) : null}
        </AmountCell>
      ),
    }),
  ]

  if (showGps) {
    columns.push(
      livePayrollColumnHelper.display({
        id: 'gps',
        header: () => (
          <TwoLineHeader
            title={`GPS (${bands.gps_job.rateLabel})`}
            subtitle={`+${formatMinutes(rates.gpsAllowanceMinutes)}`}
          />
        ),
        cell: ({ row }) => <GpsCell row={row.original} />,
      }),
    )
  }

  return columns
}
