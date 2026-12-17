import { cn } from 'cn'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { formatSalary } from '#/features/payroll/salary.presentation'
import { missingSalaryLabel } from '#/features/payroll/live-payroll.presentation'
import type { AttendancePayrollPeriod } from '#/features/payroll/attendance-payroll.types'
import type { LivePayrollRow } from '#/features/payroll/live-payroll.types'
import type { SalaryTermsAction } from '#/features/payroll/hooks/use-salary-terms-editor'
import {
  AmountCell,
  CellNote,
  RowFixButton,
  TwoLineHeader,
} from './column-cells'
import { canDefineSalary } from './salary-link'
import { livePayrollColumnHelper } from './live-payroll-columns.types'

const periodSubtitles: Record<AttendancePayrollPeriod, string> = {
  all: 'მთელი თვე',
  first: '1-15 რიცხვი',
  second: '16-დან ბოლომდე',
}

/** A plain amount; zero stays muted and fines use the semantic red text. */
function Money({
  amountMinor,
  tone = 'default',
}: {
  amountMinor: number
  tone?: 'default' | 'fine'
}) {
  return (
    <span
      className={cn(
        'tabular-nums',
        amountMinor === 0
          ? 'text-muted-foreground'
          : tone === 'fine'
            ? 'font-medium text-badge-red-foreground'
            : 'font-medium',
      )}
    >
      {formatSalary({ amountMinor })}
    </span>
  )
}

/** Where no salary is defined, the missing amount itself is the link that defines it. */
function SalaryCell({
  row,
  salaryTerms,
}: {
  row: LivePayrollRow
  salaryTerms: SalaryTermsAction
}) {
  return (
    <AmountCell
      amountMinor={row.salaryMinor}
      seconds={row.breakdown.totalWorkedSeconds}
      emptyLabel={missingSalaryLabel(row)}
      emptyAction={
        canDefineSalary(row, salaryTerms) ? (
          <RowFixButton
            pending={salaryTerms.pendingUserId === row.userId}
            accessibleName={`${row.employeeName}: ხელფასის განსაზღვრა`}
            label="ხელფასის განსაზღვრა"
            onClick={() =>
              void salaryTerms.start({
                userId: row.userId,
                name: row.employeeName,
              })
            }
          />
        ) : undefined
      }
    />
  )
}

/** With day-part details the salary column is hidden, so the total carries the worked hours. */
function TotalCell({
  row,
  showHours,
}: {
  row: LivePayrollRow
  showHours: boolean
}) {
  const seconds = row.breakdown.totalWorkedSeconds
  return (
    <div className="flex flex-col gap-0.5">
      {row.totalMinor === null ? (
        <span className="text-muted-foreground">-</span>
      ) : (
        <span
          className={cn(
            'font-semibold tabular-nums',
            row.totalMinor < 0 && 'text-badge-red-foreground',
          )}
        >
          {formatSalary({ amountMinor: row.totalMinor })}
        </span>
      )}
      {showHours && seconds > 0 ? (
        <CellNote>{formatWorkedTime(seconds)}</CellNote>
      ) : null}
    </div>
  )
}

/**
 * Salary, manual lines and total. With day-part details the bands replace the salary column and
 * already include the automatic rest-day bonus, so the bonus column then shows manual bonuses only.
 */
export function buildPayColumns({
  period,
  details,
  canReadPayroll,
  salaryTerms,
}: {
  period: AttendancePayrollPeriod
  details: boolean
  canReadPayroll: boolean
  salaryTerms: SalaryTermsAction
}) {
  const salary = livePayrollColumnHelper.display({
    id: 'salary',
    header: () => (
      <TwoLineHeader title="ხელფასი" subtitle={periodSubtitles[period]} />
    ),
    cell: ({ row }) => (
      <SalaryCell row={row.original} salaryTerms={salaryTerms} />
    ),
  })
  // Business trip money outside the salary: daily money, drives and a fixed salary's trip rest
  // days (docs/business-trips/business-trips-tasks.md, decision 11). It is part of the total.
  const businessTrip = livePayrollColumnHelper.display({
    id: 'businessTrip',
    header: 'მივლინება',
    cell: ({ row }) => {
      const breakdown = row.original.breakdown
      const days = breakdown.businessTripDays ?? 0
      return (
        <div className="flex flex-col gap-0.5">
          <Money amountMinor={breakdown.businessTripPayMinor ?? 0} />
          {days > 0 ? <CellNote>{`${days} დღე`}</CellNote> : null}
        </div>
      )
    },
  })
  const bonuses = livePayrollColumnHelper.display({
    id: 'bonuses',
    header: 'ბონუსები',
    cell: ({ row }) => (
      <Money amountMinor={row.original.adjustments.bonusMinor} />
    ),
  })
  const premiums = livePayrollColumnHelper.display({
    id: 'premiums',
    header: 'პრემიები',
    cell: ({ row }) => (
      <Money amountMinor={row.original.adjustments.premiumMinor} />
    ),
  })
  const fines = livePayrollColumnHelper.display({
    id: 'fines',
    header: 'ჯარიმები',
    cell: ({ row }) => (
      <Money amountMinor={row.original.adjustments.fineMinor} tone="fine" />
    ),
  })
  const total = livePayrollColumnHelper.display({
    id: 'total',
    header: 'ჯამი',
    cell: ({ row }) => <TotalCell row={row.original} showHours={details} />,
  })
  return [
    ...(details ? [] : [salary]),
    businessTrip,
    // Attendance-only reviewers still see the automatic rest-day bonus in the bonus column.
    ...(canReadPayroll ? [bonuses, premiums, fines] : details ? [] : [bonuses]),
    total,
  ]
}
