import { IconClockHour4 } from '@tabler/icons-react'
import { TimeInput } from '#/components/common/time-input'
import { Badge } from '#/components/ui/badge'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import { cn } from '#/lib/utils'
import { bandWindowLabel } from '../payroll-rates.rules'
import { RateNumberField } from './rate-number-field'
import { RulesCard } from './rules-card'
import type { PayrollRatesForm } from '../hooks/use-payroll-rates-form'
import type { HourlyBandName, RateRules } from '../payroll-rates.rules'

const bands = [
  {
    band: 'daytime',
    start: 'daytimeStart',
    label: 'დღის საათები',
    percent: null,
  },
  {
    band: 'evening',
    start: 'eveningStart',
    label: 'საღამოს საათები',
    percent: 'eveningPercent',
  },
  {
    band: 'night',
    start: 'nightStart',
    label: 'ღამის საათები',
    percent: 'nightPercent',
  },
] as const satisfies readonly {
  band: HourlyBandName
  start: keyof RateRules['bands']
  label: string
  percent: 'eveningPercent' | 'nightPercent' | null
}[]

/** The three daily bands run in order and cover the whole day: each one ends where the next starts. */
export function HourlyBandsCard({
  form,
  baseline,
}: {
  form: PayrollRatesForm
  baseline: RateRules
}) {
  return (
    <RulesCard icon={IconClockHour4} title="საათობრივი დიაპაზონები">
      <form.Subscribe selector={(state) => state.values.rules.bands}>
        {(current) => (
          <div className="divide-y">
            {bands.map(({ band, start, label, percent }) => (
              // Each row is a named group so its repeated field labels are announced with the band.
              <div
                key={band}
                role="group"
                aria-labelledby={`rate-band-${band}-title`}
                className="grid min-w-0 gap-3 p-4 sm:p-5 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,11rem)_minmax(0,11rem)] @2xl:items-start"
              >
                <div className="flex min-w-0 flex-col gap-1 @2xl:pt-7">
                  <h3 id={`rate-band-${band}-title`} className="text-label">
                    {label}
                  </h3>
                  <p className="text-caption tabular-nums text-muted-foreground">
                    {bandWindowLabel(current, band)}
                  </p>
                </div>
                <form.Field name={`rules.bands.${start}`}>
                  {(field) => {
                    const id = `rate-band-${band}`
                    const invalid = !field.state.meta.isValid
                    const changed = field.state.value !== baseline.bands[start]
                    return (
                      <Field data-invalid={invalid} className="min-w-0">
                        <FieldLabel htmlFor={id}>
                          დაწყება <span aria-hidden="true">*</span>
                        </FieldLabel>
                        <TimeInput
                          id={id}
                          required
                          className={cn(
                            'tabular-nums',
                            changed &&
                              !invalid &&
                              'border-primary/50 bg-primary/5',
                          )}
                          value={field.state.value}
                          onChange={field.handleChange}
                          onBlur={field.handleBlur}
                          aria-invalid={invalid}
                          aria-describedby={invalid ? `${id}-error` : undefined}
                        />
                        <FieldError
                          id={`${id}-error`}
                          errors={field.state.meta.errors}
                        />
                      </Field>
                    )
                  }}
                </form.Field>
                {percent ? (
                  <RateNumberField
                    form={form}
                    name={percent}
                    baseline={baseline[percent]}
                    label="კოეფიციენტი"
                  />
                ) : (
                  <div className="flex min-w-0 flex-col gap-2">
                    <span className="text-label">კოეფიციენტი</span>
                    <Badge
                      variant="outline"
                      className="h-control-md w-fit px-3"
                    >
                      საბაზისო ტარიფი · 100%
                    </Badge>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </form.Subscribe>
    </RulesCard>
  )
}
