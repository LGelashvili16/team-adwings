import { useState } from 'react'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '#/components/ui/input-group'
import { cn } from '#/lib/utils'
import { salaryAmountInput, salaryToMinor } from '../../salary.schemas'
import { formatRateValue } from '../payroll-rates.presentation'
import { RateNumberField } from './rate-number-field'
import type { PayrollRatesForm } from '../hooks/use-payroll-rates-form'
import type { RateRules } from '../payroll-rates.rules'

const MONEY_PATTERN = /^\d{1,4}([.,]\d{1,2})?$/

/**
 * The default daily money of a new trip, typed in lari and stored as exact tetri. Text that is not
 * an amount yet stores NaN, so the rule schema shows its Georgian error instead of saving it.
 */
function DailyAllowanceField({
  form,
  baseline,
}: {
  form: PayrollRatesForm
  baseline: number
}) {
  return (
    <form.Field name="rules.businessTrip.dailyAllowanceMinor">
      {(field) => (
        <DailyAllowanceInput
          value={field.state.value}
          baseline={baseline}
          invalid={!field.state.meta.isValid}
          errors={field.state.meta.errors}
          onChange={field.handleChange}
          onBlur={field.handleBlur}
        />
      )}
    </form.Field>
  )
}

function DailyAllowanceInput({
  value,
  baseline,
  invalid,
  errors,
  onChange,
  onBlur,
}: {
  value: number
  baseline: number
  invalid: boolean
  errors: Parameters<typeof FieldError>[0]['errors']
  onChange: (value: number) => void
  onBlur: () => void
}) {
  // The typed text is kept while it is being edited; the form holds the parsed tetri.
  const [text, setText] = useState(() =>
    Number.isFinite(value) ? salaryAmountInput(value) : '',
  )
  const id = 'rate-businessTrip-dailyAllowanceMinor'
  const changed = value !== baseline
  return (
    <Field data-invalid={invalid} className="min-w-0 gap-2">
      <FieldLabel htmlFor={id}>
        დღიური ანაზღაურება <span aria-hidden="true">*</span>
      </FieldLabel>
      <InputGroup
        className={cn(
          'transition-colors duration-(--duration-normal)',
          changed && !invalid && 'border-primary/50 bg-primary/5',
        )}
      >
        <InputGroupInput
          id={id}
          inputMode="decimal"
          required
          value={text}
          aria-invalid={invalid}
          aria-describedby={`${id}-help${invalid ? ` ${id}-error` : ''}`}
          onChange={(event) => {
            const next = event.target.value
            setText(next)
            onChange(
              MONEY_PATTERN.test(next.trim())
                ? salaryToMinor(next.trim())
                : Number.NaN,
            )
          }}
          onBlur={onBlur}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupText>₾</InputGroupText>
        </InputGroupAddon>
      </InputGroup>
      <FieldDescription id={`${id}-help`}>
        ახალ მივლინებას ეს თანხა მიეწერება, თითოეულ თანამშრომელს ყოველ დღეზე.
        მივლინებაში მისი შეცვლა შეიძლება.
        {changed
          ? ` ახლა: ${formatRateValue('businessTrip.dailyAllowanceMinor', baseline)}.`
          : ''}
      </FieldDescription>
      <FieldError id={`${id}-error`} errors={errors} />
    </Field>
  )
}

/**
 * Business trips (docs/business-trips/business-trips-tasks.md): the default daily money and the
 * percentage of the 8 hour day pay paid for a trip day that falls on a rest day.
 */
export function BusinessTripRulesPanel({
  form,
  baseline,
}: {
  form: PayrollRatesForm
  baseline: RateRules
}) {
  return (
    <>
      <p className="text-caption border-b px-5 py-3 text-muted-foreground">
        მივლინების ყოველი დღე 8 სამუშაო საათად ითვლება. მივლინებას ემატება
        დღიური ანაზღაურება და გზაში გატარებული დრო საბაზისო განაკვეთით.
      </p>
      <div className="grid gap-4 p-5 @lg:grid-cols-2">
        <DailyAllowanceField
          form={form}
          baseline={baseline.businessTrip.dailyAllowanceMinor}
        />
        <RateNumberField
          form={form}
          name="businessTrip.restDayPercent"
          baseline={baseline.businessTrip.restDayPercent}
          label="დასვენების დღე მივლინებაში"
          description="8 საათის ანაზღაურება დასვენების და არასამუშაო დღეს, საბაზისო განაკვეთის პროცენტით."
        />
      </div>
    </>
  )
}
