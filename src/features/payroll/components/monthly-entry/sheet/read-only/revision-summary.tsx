import { Badge } from '#/components/ui/badge'
import { Empty, EmptyHeader, EmptyTitle } from '#/components/ui/empty'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { monthlySalaryLabels } from '#/features/payroll/monthly.rules'
import {
  formatSalary,
  salaryBasisLabels,
  salaryKindLabels,
} from '#/features/payroll/salary.presentation'
import type { MonthlyEntry } from '#/features/payroll/monthly.types'
import { MonthlyAmountBreakdown } from '../../monthly-amount-breakdown'

/** Saved salary and totals of the month's record. */
export function RevisionSummary({
  revision,
  closed,
}: {
  revision: MonthlyEntry | null
  closed: boolean
}) {
  if (!revision) {
    return (
      <Empty className="rounded-xl border border-dashed">
        <EmptyHeader>
          <EmptyTitle>ამ თვის ჩანაწერი ჯერ არ არის</EmptyTitle>
        </EmptyHeader>
      </Empty>
    )
  }
  const { salary } = revision

  return (
    <section className="flex flex-col items-start gap-3 rounded-2xl border bg-card p-4 shadow-card">
      <Badge variant={closed ? 'green' : 'secondary'}>
        {closed ? 'დასრულებული' : 'მონახაზი'}
      </Badge>
      {salary ? (
        <>
          <p className="text-muted-foreground">
            {salaryKindLabels[salary.kind]} · {formatSalary(salary)}
          </p>
          {salary.kind === 'hourly' ? (
            <p>
              დადასტურებული დრო · {formatWorkedTime(revision.workedSeconds)}
            </p>
          ) : null}
        </>
      ) : (
        <p className="text-muted-foreground">თვის ხელფასი დასადასტურებელია.</p>
      )}
      <div className="flex w-full flex-col gap-1.5 border-t pt-3">
        <MonthlyAmountBreakdown
          amounts={revision}
          baseLabel={salary ? monthlySalaryLabels.all : undefined}
        />
      </div>
      <dl className="grid w-full grid-cols-[1fr_auto] gap-2 border-t pt-3">
        {salary ? (
          <>
            <dt className="text-muted-foreground">თანხის ტიპი</dt>
            <dd>{salaryBasisLabels[salary.amountBasis]}</dd>
          </>
        ) : null}
        <dt className="font-semibold">
          {salary ? 'თვის ჯამი' : 'დამატებების ჯამი'}
        </dt>
        <dd className="font-semibold tabular-nums">
          {formatSalary({ amountMinor: revision.totalMinor })}
        </dd>
      </dl>
    </section>
  )
}
