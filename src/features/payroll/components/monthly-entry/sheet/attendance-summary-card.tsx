import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { formatSalary } from '#/features/payroll/salary.presentation'
import type { MonthlyDetail } from '#/features/payroll/monthly.types'
import { mixedCalculatedBaseMinor } from './monthly-entry-sheet.rules'

type AttendanceSummary = NonNullable<MonthlyDetail['attendanceSummary']>

function AmountRow({
  label,
  amountMinor,
  total = false,
}: {
  label: ReactNode
  amountMinor: number
  total?: boolean
}) {
  return (
    <div
      className={
        total
          ? 'flex items-center justify-between gap-2 border-t pt-2 font-medium tabular-nums'
          : 'flex items-center justify-between gap-2 tabular-nums'
      }
    >
      <span className={total ? undefined : 'text-muted-foreground'}>
        {label}
      </span>
      <strong>{formatSalary({ amountMinor })}</strong>
    </div>
  )
}

/** Pay calculated from attendance for this month, with a link to its review. */
export function AttendanceSummaryCard({
  summary,
  month,
  employeeName,
}: {
  summary: AttendanceSummary
  month: string
  employeeName: string
}) {
  const calculatedBaseMinor = mixedCalculatedBaseMinor(summary)
  const needsReviewCount =
    summary.salaryNeedsReviewCount + summary.adjustmentsNeedsReviewCount

  return (
    <section className="flex flex-col gap-2.5 rounded-xl border bg-muted/25 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">დასწრებით გამოთვლილი მონაცემები</h3>
        <Link
          to="/manage/payroll/review"
          search={{ month, q: employeeName, onlyFlagged: false, page: 1 }}
          className="text-xs font-medium text-primary underline-offset-4 hover:underline"
        >
          გადამოწმებაზე გადასვლა
        </Link>
      </div>
      {summary.hasMixedSalaryKinds ? (
        summary.fixedProrationComplete ? (
          summary.fixedProrationSegments.map((segment) => (
            <AmountRow
              key={`${segment.version}-${segment.startDate}`}
              label={
                <>
                  ფიქსირებული ნაწილი ({segment.startDate} - {segment.endDate} ·{' '}
                  {segment.coveredWorkingDays} / {segment.totalWorkingDays}{' '}
                  სამუშაო დღე)
                </>
              }
              amountMinor={segment.amountMinor}
            />
          ))
        ) : (
          <Alert variant="warning" role="status">
            <AlertDescription>
              ამ თვეში ფიქსირებული და საათობრივი ტარიფი იცვლება, თუმცა სამუშაო
              განრიგი არასრულია. დაადასტურეთ თვის ხელფასი ხელით.
            </AlertDescription>
          </Alert>
        )
      ) : null}
      {summary.autoBonusMinor > 0 ? (
        <AmountRow
          label="დასვენების დღის ავტომატური ბონუსი"
          amountMinor={summary.autoBonusMinor}
        />
      ) : null}
      {summary.hourlyCalculatedMinor > 0 ? (
        <AmountRow
          label={
            <>
              საათობრივი დარიცხვა (
              {formatWorkedTime(summary.hourlyPayableSeconds)})
            </>
          }
          amountMinor={summary.hourlyCalculatedMinor}
        />
      ) : null}
      {calculatedBaseMinor !== null ? (
        <AmountRow
          label="ჯამური გამოთვლილი საბაზო ხელფასი"
          amountMinor={calculatedBaseMinor}
          total
        />
      ) : null}
      {needsReviewCount > 0 ? (
        <Alert variant="warning" role="status">
          <AlertDescription>
            გაცემამდე საჭიროა HR-ის ან ადმინისტრატორის გადამოწმება (
            {needsReviewCount} ჩანაწერი).
          </AlertDescription>
        </Alert>
      ) : null}
    </section>
  )
}
