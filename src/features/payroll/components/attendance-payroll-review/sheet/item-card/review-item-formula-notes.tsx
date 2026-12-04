import type { ReactNode } from 'react'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import type {
  AttendancePayrollDailySummary,
  AttendancePayrollItem,
} from '#/features/payroll/attendance-payroll.types'
import { formatSalary } from '#/features/payroll/salary.presentation'

const money = (amountMinor: number) => formatSalary({ amountMinor })

function FormulaNote({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground tabular-nums">
      {children}
    </p>
  )
}

/** Shows the inputs behind the calculated amount so HR can verify it without opening the rules. */
export function ReviewItemFormulaNotes({
  item,
  daySummary,
}: {
  item: AttendancePayrollItem
  daySummary: AttendancePayrollDailySummary | null
}) {
  const { formula } = item
  const scheduledSeconds = daySummary?.scheduledSeconds ?? 0

  return (
    <>
      {item.itemKind === 'hourly_earning' &&
      formula.hourlyRateMinor !== undefined ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
          <span>საათობრივი ტარიფი: {money(formula.hourlyRateMinor)} / სთ</span>
          {scheduledSeconds > 0 ? (
            <>
              <span aria-hidden="true">·</span>
              <span>განრიგი: {formatWorkedTime(scheduledSeconds)}</span>
            </>
          ) : null}
        </p>
      ) : null}

      {formula.monthlySalaryMinor !== undefined &&
      formula.workingDays !== undefined ? (
        <FormulaNote>
          ფორმულა: ({money(formula.monthlySalaryMinor)} ÷ {formula.workingDays}{' '}
          სამუშაო დღე) × 1.30
          {item.calculatedAmountMinor !== null
            ? ` = ${money(item.calculatedAmountMinor)}`
            : ''}
        </FormulaNote>
      ) : null}

      {formula.allowanceMinutes !== undefined &&
      formula.hourlyRateMinor !== undefined ? (
        <FormulaNote>
          ტარიფი: {money(formula.hourlyRateMinor)} / სთ · კოეფიციენტი 1.30 ·
          დანამატი +{formula.allowanceMinutes} წთ
        </FormulaNote>
      ) : null}
    </>
  )
}
