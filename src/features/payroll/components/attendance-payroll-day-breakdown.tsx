import { cn } from 'cn'
import { Badge } from '#/components/ui/badge'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { formatSalary } from '../salary.presentation'
import { hourlyBandDetails } from '../attendance-payroll.presentation'
import { formatMinutes } from '../rates/payroll-rates.presentation'
import { premiumLabel } from '../rates/payroll-rates.rules'
import type { AttendancePayrollDailySummary } from '../attendance-payroll.types'
import type { RateRules } from '../rates/payroll-rates.rules'

export type BreakdownRowData = {
  key: string
  title: string
  window?: string
  rateLabel: string
  badgeVariant: 'outline' | 'secondary' | 'blue' | 'purple' | 'orange'
  seconds: number
  amountMinor: number | null
  muted?: boolean
  note?: string
}

export function buildDailyBreakdownRows(
  day: AttendancePayrollDailySummary,
  salaryKind: 'monthly' | 'hourly' | null,
  rates: RateRules,
  includeEmptyBaseBands = false,
): BreakdownRowData[] {
  const bands = hourlyBandDetails(rates)
  const hasSalary = salaryKind !== null
  const isRestDay = day.scheduleKind === 'day_off'
  const rows: BreakdownRowData[] = []

  const pushWorkingBand = (
    key: string,
    title: string,
    window: string,
    rateLabel: string,
    badgeVariant: BreakdownRowData['badgeVariant'],
    seconds: number,
    amountMinor: number,
  ) => {
    if (!includeEmptyBaseBands && seconds <= 0 && amountMinor <= 0) return
    if (isRestDay && seconds <= 0 && amountMinor <= 0) return
    rows.push({
      key,
      title,
      window,
      rateLabel,
      badgeVariant,
      seconds,
      amountMinor: hasSalary ? amountMinor : null,
      muted: seconds <= 0 && amountMinor <= 0,
    })
  }

  pushWorkingBand(
    'standard',
    bands.daytime.title,
    bands.daytime.window,
    bands.daytime.rateLabel,
    'outline',
    day.standardSeconds,
    day.standardAmountMinor,
  )
  pushWorkingBand(
    'evening',
    bands.evening.title,
    bands.evening.window,
    bands.evening.rateLabel,
    'secondary',
    day.eveningSeconds,
    day.eveningAmountMinor,
  )
  pushWorkingBand(
    'night',
    bands.night.title,
    bands.night.window,
    bands.night.rateLabel,
    'secondary',
    day.nightSeconds,
    day.nightAmountMinor,
  )

  if (
    isRestDay ||
    day.restDaySeconds > 0 ||
    day.restDayAmountMinor > 0 ||
    includeEmptyBaseBands
  ) {
    rows.push({
      key: 'rest_day',
      title: 'დასვენების დღე',
      window: 'არასამუშაო დღე',
      // Fixed salaries earn the rest-day bonus; hourly pay uses the rest-day premium.
      rateLabel:
        salaryKind === 'monthly'
          ? premiumLabel(rates.fixedRestDayBonusPercent)
          : bands.rest_day.rateLabel,
      badgeVariant: 'blue',
      seconds: day.restDaySeconds,
      amountMinor: hasSalary ? day.restDayAmountMinor : null,
      muted: day.restDaySeconds <= 0 && day.restDayAmountMinor <= 0,
    })
  }

  const pendingGps = day.pendingGpsSeconds ?? 0
  if (day.gpsSeconds > 0 || day.gpsAmountMinor > 0 || pendingGps > 0) {
    rows.push({
      key: 'gps',
      title: 'GPS ობიექტი',
      window:
        pendingGps > 0 && day.gpsSeconds === 0
          ? 'გადასამოწმებელია'
          : `+${formatMinutes(rates.gpsAllowanceMinutes)}`,
      rateLabel: bands.gps_job.rateLabel,
      badgeVariant: 'purple',
      seconds: day.gpsSeconds > 0 ? day.gpsSeconds : pendingGps,
      amountMinor:
        day.gpsSeconds > 0 || day.gpsAmountMinor > 0
          ? hasSalary
            ? day.gpsAmountMinor
            : null
          : null,
      muted: day.gpsSeconds === 0 && day.gpsAmountMinor === 0,
      note:
        pendingGps > 0 && day.gpsSeconds === 0 ? 'ჯამში არ შედის' : undefined,
    })
  }

  return rows
}

/** Structured per-section hours and salary breakdown list reused in review cards and weekly day popovers. */
export function DayBreakdownRows({
  rows,
  totalSeconds,
  totalAmountMinor,
  totalNote,
  showTotal = false,
  compact = false,
  embedded = false,
}: {
  rows: readonly BreakdownRowData[]
  totalSeconds?: number
  totalAmountMinor?: number | null
  totalNote?: string
  showTotal?: boolean
  compact?: boolean
  /** Drops the frame so the rows can sit inside a surrounding panel, such as a review day card. */
  embedded?: boolean
}) {
  if (rows.length === 0) return null

  return (
    <div
      className={cn(
        !embedded &&
          'overflow-hidden rounded-lg border border-border/70 bg-muted/20',
      )}
    >
      <ul className="divide-y divide-border/60">
        {rows.map((row) => (
          <li
            key={row.key}
            className={cn(
              'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 text-xs',
              compact ? 'px-2.5 py-1.5' : 'px-3 py-2',
              row.muted && 'opacity-55',
            )}
          >
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="font-medium text-foreground">{row.title}</span>
              <Badge
                variant={row.badgeVariant}
                className="h-4.5 px-1.5 text-[10px] tabular-nums"
              >
                {row.rateLabel}
              </Badge>
              {row.window ? (
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  {row.window}
                </span>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-3 tabular-nums">
              <span
                className={cn(
                  'text-muted-foreground',
                  row.seconds > 0 && 'text-foreground/80',
                )}
              >
                {row.seconds > 0 ? formatWorkedTime(row.seconds) : '00:00:00'}
              </span>
              <span
                className={cn(
                  'min-w-20 text-right font-semibold',
                  row.amountMinor === null || row.amountMinor === 0
                    ? 'font-normal text-muted-foreground'
                    : 'text-foreground',
                )}
              >
                {row.amountMinor !== null
                  ? formatSalary({ amountMinor: row.amountMinor })
                  : (row.note ?? '-')}
              </span>
            </div>
          </li>
        ))}
      </ul>
      {showTotal ? (
        <div
          className={cn(
            'flex items-center justify-between gap-2 border-t border-border/70 bg-muted/35 text-xs tabular-nums',
            compact ? 'px-2.5 py-1.5' : 'px-3 py-2',
          )}
        >
          <span className="font-medium text-muted-foreground">დღის ჯამი</span>
          <div className="flex items-center gap-3">
            {totalSeconds !== undefined && totalSeconds > 0 ? (
              <span className="font-medium text-muted-foreground">
                {formatWorkedTime(totalSeconds)}
              </span>
            ) : null}
            <span className="min-w-20 text-right font-semibold text-foreground">
              {totalAmountMinor !== null && totalAmountMinor !== undefined
                ? formatSalary({ amountMinor: totalAmountMinor })
                : (totalNote ?? '-')}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  )
}
