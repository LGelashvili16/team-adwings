import {
  payrollRatesFormId,
  usePayrollRatesForm,
  viewTimeline,
} from '../hooks/use-payroll-rates-form'
import { resolveRateRulesForMonth } from '../payroll-rates.rules'
import { HourlyBandsCard } from './hourly-bands-card'
import {
  GpsRulesCard,
  RestDayRulesCard,
  ReviewLimitsCard,
} from './premium-rules-cards'
import { RateChangeCard } from './rate-change-card'
import type { PayrollRatesView } from '../payroll-rates.types'

/**
 * The editable rule groups plus the save card. Changed fields are compared with the rules that
 * would otherwise apply in the chosen start month, so a later scheduled change is never hidden.
 */
export function PayrollRatesEditor({
  actorId,
  view,
}: {
  actorId: string
  view: PayrollRatesView
}) {
  const { form, error } = usePayrollRatesForm(actorId, view)
  const timeline = viewTimeline(view)
  return (
    <form
      id={payrollRatesFormId}
      noValidate
      aria-label="ანაზღაურების წესების ცვლილება"
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <form.Subscribe selector={(state) => state.values.effectiveMonth}>
        {(effectiveMonth) => {
          const baseline = resolveRateRulesForMonth(
            timeline,
            effectiveMonth,
          ).rules
          return (
            <div className="flex min-w-0 flex-col gap-group-gap">
              <HourlyBandsCard form={form} baseline={baseline} />
              <div className="grid min-w-0 gap-group-gap 2xl:grid-cols-2">
                <RestDayRulesCard form={form} baseline={baseline} />
                <GpsRulesCard form={form} baseline={baseline} />
              </div>
              <ReviewLimitsCard form={form} baseline={baseline} />
              <RateChangeCard
                form={form}
                baseline={baseline}
                earliestMonth={view.earliestMonth}
                currentMonth={view.currentMonth}
                hourlyEmployeeCount={view.hourlyEmployeeCount}
                error={error}
              />
            </div>
          )
        }}
      </form.Subscribe>
    </form>
  )
}
