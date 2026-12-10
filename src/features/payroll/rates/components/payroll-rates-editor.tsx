import { useState } from 'react'
import {
  payrollRatesFormId,
  usePayrollRatesForm,
  viewTimeline,
} from '../hooks/use-payroll-rates-form'
import { resolveRateRulesForMonth } from '../payroll-rates.rules'
import { RateChangeCard } from './rate-change-card'
import { RateRulesTabs, isRateSection } from './rate-rules-tabs'
import { RatesOverviewCard } from './rates-overview-card'
import type { RateSection } from '../payroll-rates.presentation'
import type { PayrollRatesView } from '../payroll-rates.types'

/**
 * The rule groups in one tabbed card, beside the rules in force and a pinned save panel.
 * Changed fields are compared with the rules that would otherwise apply in the chosen start
 * month, so a later scheduled change is never hidden.
 */
export function PayrollRatesEditor({
  actorId,
  view,
}: {
  actorId: string
  view: PayrollRatesView
}) {
  const [section, setSection] = useState<RateSection>('clock')
  const { form, error } = usePayrollRatesForm(actorId, view, (field) => {
    const owner = field.closest<HTMLElement>('[data-rate-section]')?.dataset
      .rateSection
    if (isRateSection(owner)) setSection(owner)
  })
  const timeline = viewTimeline(view)
  return (
    <form
      id={payrollRatesFormId}
      noValidate
      aria-label="ანაზღაურების წესების ცვლილება"
      onSubmit={(event) => {
        event.preventDefault()
        // React bubbles submit events through portals, so the cancel dialog's own form in the
        // status card would otherwise also save the rules. Only this form's submit counts.
        if (event.target !== event.currentTarget) return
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
            <div className="grid min-w-0 items-start gap-group-gap xl:grid-cols-[minmax(0,1fr)_22rem]">
              <RateRulesTabs
                form={form}
                baseline={baseline}
                section={section}
                onSectionChange={setSection}
              />
              {/* The column stretches to the row so the save panel can stay pinned in it. */}
              <div className="flex min-w-0 flex-col gap-group-gap xl:self-stretch">
                <RatesOverviewCard actorId={actorId} view={view} />
                <div className="min-w-0 xl:sticky xl:top-4">
                  <RateChangeCard
                    form={form}
                    baseline={baseline}
                    earliestMonth={view.earliestMonth}
                    currentMonth={view.currentMonth}
                    hourlyEmployeeCount={view.hourlyEmployeeCount}
                    error={error}
                  />
                </div>
              </div>
            </div>
          )
        }}
      </form.Subscribe>
    </form>
  )
}
