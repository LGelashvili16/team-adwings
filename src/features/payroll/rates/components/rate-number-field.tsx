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
import {
  formatRateValue,
  rateFieldLabels,
  rateFieldMaxMinutes,
  rateFieldMinMinutes,
  rateFieldUnit,
} from '../payroll-rates.presentation'
import type { PayrollRatesForm } from '../hooks/use-payroll-rates-form'
import type { RateNumberField as RateField } from '../payroll-rates.presentation'
import type { ReactNode } from 'react'

const unitSuffix = {
  percent: '%',
  minutes: 'წთ',
  speed: 'კმ/სთ',
  money: '₾',
} as const

/**
 * One numeric rule (a percentage, minutes or a speed). When the value differs from the rule that applies
 * to the selected start month, the field is tinted and shows the current value for comparison.
 */
export function RateNumberField({
  form,
  name,
  baseline,
  label = rateFieldLabels[name],
  description,
  labelClassName,
}: {
  form: PayrollRatesForm
  name: RateField
  baseline: number
  label?: string
  description?: ReactNode
  /** Lets a table row hide the label visually while keeping it as the accessible name. */
  labelClassName?: string
}) {
  const unit = rateFieldUnit(name)
  const percent = unit === 'percent'
  return (
    <form.Field name={`rules.${name}`}>
      {(field) => {
        const id = `rate-${name.replace('.', '-')}`
        const invalid = !field.state.meta.isValid
        const changed = field.state.value !== baseline
        const describedBy =
          [
            description || changed ? `${id}-help` : undefined,
            invalid ? `${id}-error` : undefined,
          ]
            .filter(Boolean)
            .join(' ') || undefined
        return (
          <Field data-invalid={invalid} className="min-w-0 gap-2">
            <FieldLabel htmlFor={id} className={labelClassName}>
              {label} <span aria-hidden="true">*</span>
            </FieldLabel>
            <InputGroup
              className={cn(
                'transition-colors duration-(--duration-normal)',
                changed && !invalid && 'border-primary/50 bg-primary/5',
              )}
            >
              <InputGroupInput
                id={id}
                type="number"
                inputMode="numeric"
                required
                min={percent ? 100 : rateFieldMinMinutes(name)}
                max={percent ? 300 : rateFieldMaxMinutes(name)}
                step={percent ? 1 : 5}
                className="tabular-nums"
                value={Number.isNaN(field.state.value) ? '' : field.state.value}
                onChange={(event) =>
                  field.handleChange(
                    event.target.value === ''
                      ? Number.NaN
                      : Number(event.target.value),
                  )
                }
                onBlur={field.handleBlur}
                aria-invalid={invalid}
                aria-describedby={describedBy}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupText>{unitSuffix[unit]}</InputGroupText>
              </InputGroupAddon>
            </InputGroup>
            {description || changed ? (
              <FieldDescription id={`${id}-help`} className="tabular-nums">
                {changed
                  ? `ამჟამად: ${formatRateValue(name, baseline)}`
                  : description}
              </FieldDescription>
            ) : null}
            <FieldError id={`${id}-error`} errors={field.state.meta.errors} />
          </Field>
        )
      }}
    </form.Field>
  )
}
