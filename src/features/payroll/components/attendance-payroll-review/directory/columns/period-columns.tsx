import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { GpsZoneVisitsPopover } from '#/features/gps/components/gps-zone-visits-popover'
import { hourlyBandDetails } from '#/features/payroll/attendance-payroll.presentation'
import { formatMinutes } from '#/features/payroll/rates/payroll-rates.presentation'
import { premiumLabel } from '#/features/payroll/rates/payroll-rates.rules'
import type { RateRules } from '#/features/payroll/rates/payroll-rates.rules'
import type {
  AttendancePayrollPeriod,
  AttendancePayrollReviewRow,
} from '#/features/payroll/attendance-payroll.types'
import { AmountCell, CellNote, TwoLineHeader } from './column-cells'
import { reviewColumnHelper } from './review-columns.types'

const totalSubtitles: Record<AttendancePayrollPeriod, string> = {
  all: 'ხელფასი + ბონუსი',
  first: '1/2 · 1-15 რიცხვი',
  second: '2/2 · 16-დან ბოლომდე',
}

/** Premium bands have no meaningful amount without a salary term. */
const premiumAmount = (row: AttendancePayrollReviewRow, amountMinor: number) =>
  row.salaryKind !== null ? amountMinor : null

/** The GPS column appears only when some visible employee has GPS time, pay, pending conflicts or visits. */
export function hasGpsActivity(rows: readonly AttendancePayrollReviewRow[]) {
  return rows.some(
    ({ breakdown, gpsVisits }) =>
      breakdown.gpsSeconds > 0 ||
      breakdown.gpsAmountMinor > 0 ||
      (breakdown.pendingGpsSeconds ?? 0) > 0 ||
      (gpsVisits?.length ?? 0) > 0,
  )
}

function ShiftFulfillmentNote({ row }: { row: AttendancePayrollReviewRow }) {
  const { fulfilledShiftDays, scheduledShiftDays } = row.breakdown
  if (row.salaryKind === null || scheduledShiftDays === 0) return null
  return (
    <CellNote>
      სრული ცვლა: {fulfilledShiftDays}/{scheduledShiftDays}
    </CellNote>
  )
}

function GpsCell({ row }: { row: AttendancePayrollReviewRow }) {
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

/** Pay band columns for a whole month or a half-month period. */
export function buildPeriodColumns({
  period,
  rates,
  showGps,
}: {
  period: AttendancePayrollPeriod
  rates: RateRules
  showGps: boolean
}) {
  const bands = hourlyBandDetails(rates)
  const columns = [
    reviewColumnHelper.display({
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
              ? 'დასადასტურებელია'
              : undefined
          }
        >
          <ShiftFulfillmentNote row={row} />
        </AmountCell>
      ),
    }),
    reviewColumnHelper.display({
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
    reviewColumnHelper.display({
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
    reviewColumnHelper.display({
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
      reviewColumnHelper.display({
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

  columns.push(
    reviewColumnHelper.display({
      id: 'total',
      header: () => (
        <TwoLineHeader title="ჯამი" subtitle={totalSubtitles[period]} />
      ),
      cell: ({ row: { original: row } }) => (
        <AmountCell
          amountMinor={row.breakdown.totalEarnedMinor}
          seconds={row.breakdown.totalWorkedSeconds}
          emphasis="semibold"
        >
          {row.breakdown.fixedBaseNeedsConfirmation ? (
            <CellNote>საბაზო დასადასტურებელია</CellNote>
          ) : null}
        </AmountCell>
      ),
    }),
  )

  return columns
}
