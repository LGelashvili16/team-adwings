import { IconArrowRight } from '@tabler/icons-react'
import { payrollRateRulesSchema } from '../payroll-rates.schemas'
import {
  exampleHourlyAmount,
  rateDifferences,
} from '../payroll-rates.presentation'
import type { PayrollRatesForm } from '../hooks/use-payroll-rates-form'
import type { RateRules } from '../payroll-rates.rules'

/** Example base rate for the preview line: 20 GEL per hour, in tetri. */
const exampleRateMinor = 2000

/** Live summary of what the save will change, so the effect is clear before confirming. */
export function RateChangePreview({
  form,
  baseline,
  currentMonth,
  hourlyEmployeeCount,
}: {
  form: PayrollRatesForm
  baseline: RateRules
  currentMonth: string
  hourlyEmployeeCount: number
}) {
  return (
    <form.Subscribe
      selector={(state) => ({
        rules: state.values.rules,
        month: state.values.effectiveMonth,
      })}
    >
      {({ rules, month }) => {
        const parsed = payrollRateRulesSchema.safeParse(rules)
        const differences = parsed.success
          ? rateDifferences(baseline, parsed.data)
          : []
        return (
          <section
            aria-labelledby="rate-preview-title"
            aria-live="polite"
            className="flex flex-col gap-3 rounded-xl border bg-muted/30 p-3"
          >
            <h3 id="rate-preview-title" className="text-label">
              {differences.length > 0
                ? `ცვლილებები (${differences.length})`
                : 'ცვლილებები'}
            </h3>
            {differences.length === 0 ? (
              <p className="text-caption text-muted-foreground">
                {parsed.success
                  ? 'მნიშვნელობები არ შეცვლილა.'
                  : 'შეასწორეთ მონიშნული ველები.'}
              </p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {differences.map((difference) => (
                  <li
                    key={difference.label}
                    className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm"
                  >
                    <span className="min-w-0 flex-1 text-muted-foreground">
                      {difference.label}
                    </span>
                    <span className="flex items-center gap-1.5 tabular-nums">
                      <span className="text-muted-foreground line-through">
                        {difference.before}
                      </span>
                      <IconArrowRight
                        className="size-icon-sm text-muted-foreground"
                        aria-label="ახალი მნიშვნელობა"
                      />
                      <span className="font-medium">{difference.after}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {parsed.success ? (
              <p className="text-caption text-muted-foreground tabular-nums">
                მაგალითი 20 ₾/სთ-ზე: საღამო{' '}
                {exampleHourlyAmount(
                  exampleRateMinor,
                  parsed.data.eveningPercent,
                )}
                , ღამე{' '}
                {exampleHourlyAmount(
                  exampleRateMinor,
                  parsed.data.nightPercent,
                )}
                , დასვენების დღე{' '}
                {exampleHourlyAmount(
                  exampleRateMinor,
                  parsed.data.hourlyRestDayPercent,
                )}
              </p>
            ) : null}
            <p className="text-caption text-muted-foreground">
              {month === currentMonth
                ? 'მიმდინარე თვის გამოუცემელი დარიცხვები თავიდან გამოითვლება.'
                : 'წინა თვეები უცვლელი რჩება.'}{' '}
              საათობრივი ანაზღაურების თანამშრომლები: {hourlyEmployeeCount}
            </p>
          </section>
        )
      }}
    </form.Subscribe>
  )
}
