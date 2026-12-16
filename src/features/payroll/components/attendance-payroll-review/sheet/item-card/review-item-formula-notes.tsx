import type { ReactNode } from 'react'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import type {
  AttendancePayrollDailySummary,
  AttendancePayrollItem,
} from '#/features/payroll/attendance-payroll.types'
import { formatSalary } from '#/features/payroll/salary.presentation'
import { formatMinutes } from '#/features/payroll/rates/payroll-rates.presentation'
import {
  DEFAULT_PAYROLL_RATE_RULES,
  multiplierLabel,
} from '#/features/payroll/rates/payroll-rates.rules'

const money = (amountMinor: number) => formatSalary({ amountMinor })
const duration = (seconds: number) => formatMinutes(Math.round(seconds / 60))

function FormulaNote({ children }: { children: ReactNode }) {
  return (
    <p className="text-caption rounded-lg bg-muted/40 px-3 py-1.5 tabular-nums">
      {children}
    </p>
  )
}

/**
 * Short facts for the card footer: the hourly rate and the day's schedule. Returned as separate
 * nodes so the footer can join them with its own separators.
 */
export function reviewItemRateFacts(
  item: AttendancePayrollItem,
  daySummary: AttendancePayrollDailySummary | null,
): ReactNode[] {
  const facts: ReactNode[] = []
  if (
    item.itemKind === 'hourly_earning' &&
    item.formula.hourlyRateMinor !== undefined
  ) {
    facts.push(
      <span key="rate">
        საათობრივი ტარიფი: {money(item.formula.hourlyRateMinor)} / სთ
      </span>,
    )
    const scheduledSeconds = daySummary?.scheduledSeconds ?? 0
    if (scheduledSeconds > 0) {
      facts.push(
        <span key="schedule">
          განრიგი: {formatWorkedTime(scheduledSeconds)}
        </span>,
      )
    }
  }
  return facts
}

/** Shows the inputs behind the calculated amount so HR can verify it without opening the rules. */
export function ReviewItemFormulaNotes({
  item,
}: {
  item: AttendancePayrollItem
}) {
  const { formula } = item

  return (
    <>
      {formula.monthlySalaryMinor !== undefined &&
      formula.workingDays !== undefined ? (
        <FormulaNote>
          ფორმულა: ({money(formula.monthlySalaryMinor)} ÷ {formula.workingDays}{' '}
          სამუშაო დღე) ×{' '}
          {multiplierLabel(
            formula.multiplierPercent ??
              DEFAULT_PAYROLL_RATE_RULES.fixedRestDayBonusPercent,
          )}
          {item.calculatedAmountMinor !== null
            ? ` = ${money(item.calculatedAmountMinor)}`
            : ''}
        </FormulaNote>
      ) : null}

      {formula.restDayBasis === 'hour' &&
      formula.monthlySalaryMinor !== undefined &&
      formula.scheduledMonthSeconds !== undefined &&
      formula.hourlyRateMinor !== undefined ? (
        <FormulaNote>
          საათობრივი განაკვეთი: {money(formula.monthlySalaryMinor)} ÷{' '}
          {duration(formula.scheduledMonthSeconds)} ={' '}
          {money(formula.hourlyRateMinor)} / სთ · ფორმულა:{' '}
          {money(formula.hourlyRateMinor)} ×{' '}
          {duration(item.calculatedSeconds ?? 0)} ×{' '}
          {multiplierLabel(
            formula.multiplierPercent ??
              DEFAULT_PAYROLL_RATE_RULES.fixedRestDayBonusPercent,
          )}
          {item.calculatedAmountMinor !== null
            ? ` = ${money(item.calculatedAmountMinor)}`
            : ''}
        </FormulaNote>
      ) : null}

      {item.itemKind === 'fixed_evening_premium' &&
      formula.monthlySalaryMinor !== undefined &&
      formula.scheduledMonthSeconds !== undefined &&
      formula.hourlyRateMinor !== undefined ? (
        <FormulaNote>
          საათობრივი განაკვეთი: {money(formula.monthlySalaryMinor)} ÷{' '}
          {duration(formula.scheduledMonthSeconds)} ={' '}
          {money(formula.hourlyRateMinor)} / სთ · ხელფასი ძირითად საათს უკვე
          ფარავს, ამიტომ ითვლება მხოლოდ დანამატი
        </FormulaNote>
      ) : null}

      {item.itemKind === 'gps_travel' &&
      formula.hourlyRateMinor !== undefined ? (
        <FormulaNote>
          ტარიფი: {money(formula.hourlyRateMinor)} / სთ · ძირითადი განაკვეთი,
          საღამოს და ღამის დანამატის გარეშე · ანაზღაურდება ფაქტობრივი და
          დაგეგმილი დროიდან უმცირესი
        </FormulaNote>
      ) : null}

      {item.itemKind === 'fixed_gps_travel' &&
      formula.hourlyRateMinor !== undefined ? (
        <FormulaNote>
          საათობრივი ეკვივალენტი: {money(formula.hourlyRateMinor)} / სთ ·
          ხელფასს დაემატება მხოლოდ ბონუსად ან პრემიად დამატების შემდეგ
        </FormulaNote>
      ) : null}

      {item.itemKind === 'gps_job_earning' &&
      formula.hourlyRateMinor !== undefined ? (
        <FormulaNote>
          ტარიფი: {money(formula.hourlyRateMinor)} / სთ · GPS მონაკვეთების
          კოეფიციენტებით
          {formula.allowanceMinutes
            ? ` · დანამატი +${formula.allowanceMinutes} წთ`
            : ''}
        </FormulaNote>
      ) : null}
    </>
  )
}
