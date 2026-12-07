import { IconInfoCircle } from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '#/components/ui/input-group'
import { RadioGroup, RadioGroupItem } from '#/components/ui/radio-group'
import { Skeleton } from '#/components/ui/skeleton'
import {
  formatSalary,
  salaryBasisLabels,
} from '#/features/payroll/salary.presentation'
import { formatGeorgianMonth } from '#/lib/date-format'
import {
  compensationModeSchema,
  compensationModes,
  compensationMonths,
} from '../employment.schemas'
import type { SalaryTerm } from '#/features/payroll/salary.types'
import type { CompensationMode } from '../employment.schemas'
import type { FieldState } from './end-employment-fields'

/** Salary agreement used only to preview month-based amounts; the server prices them again. */
export type CompensationSalary =
  { status: 'loading' } | { status: 'ready'; term: SalaryTerm | null }

const modeLabels: Record<CompensationMode, string> = {
  none: 'არ ეკუთვნის',
  one_month: '1 თვის ხელფასი',
  two_months: '2 თვის ხელფასი',
  manual: 'სხვა თანხა',
}

/** Shown instead of the inputs when the actor has no payroll rights. */
export function CompensationRightsNote() {
  return (
    <Alert variant="info" role="note">
      <IconInfoCircle aria-hidden="true" />
      <AlertDescription>
        კომპენსაციას ხელფასების მართვის უფლების მქონე პირი დაამატებს ბოლო
        სამუშაო თვის უწყისში.
      </AlertDescription>
    </Alert>
  )
}

function monthPreview(salary: CompensationSalary, months: number) {
  if (salary.status === 'loading')
    return <Skeleton aria-hidden="true" className="h-4 w-20" />
  const term = salary.term
  if (term?.kind !== 'monthly') return null
  return (
    <span className="text-caption tabular-nums">
      {formatSalary({ amountMinor: term.amountMinor * months })}
      {term.amountBasis === 'gross' ? ` · ${salaryBasisLabels.gross}` : null}
    </span>
  )
}

/**
 * Compensation choice for a company-initiated ending: none, one or two months
 * of the fixed monthly salary in effect on the last working day, or a typed amount.
 */
export function CompensationModeField({
  endDate,
  salary,
  value,
  isValid,
  errors,
  onChange,
}: FieldState<CompensationMode> & {
  endDate: string
  salary: CompensationSalary
}) {
  const month = endDate ? formatGeorgianMonth(endDate.slice(0, 7)) : null
  const monthlyAvailable =
    salary.status === 'ready' && salary.term?.kind === 'monthly'
  return (
    <FieldSet data-invalid={!isValid} className="gap-3">
      <FieldLegend variant="label" id="departure-compensation-mode">
        კომპენსაცია
      </FieldLegend>
      <RadioGroup
        aria-labelledby="departure-compensation-mode"
        aria-describedby="departure-compensation-help"
        value={value}
        onValueChange={(next) => {
          const parsed = compensationModeSchema.safeParse(next)
          if (parsed.success) onChange(parsed.data)
        }}
        className="grid-cols-1 sm:grid-cols-2"
      >
        {compensationModes.map((mode) => {
          const months = mode in compensationMonths
          const disabled = months && !monthlyAvailable
          return (
            <div
              key={mode}
              data-disabled={disabled || undefined}
              className="relative flex min-w-0 items-center gap-2.5 rounded-lg border bg-muted/20 p-2.5 has-data-checked:border-primary/40 has-data-checked:bg-accent/55 data-disabled:opacity-60"
            >
              <RadioGroupItem
                id={`departure-compensation-${mode}`}
                value={mode}
                disabled={disabled}
                className="z-10"
              />
              <FieldLabel
                htmlFor={`departure-compensation-${mode}`}
                className="flex min-w-0 cursor-pointer flex-col items-start gap-0.5 text-sm after:absolute after:inset-0"
              >
                {modeLabels[mode]}
                {mode === 'one_month' || mode === 'two_months'
                  ? monthPreview(salary, compensationMonths[mode])
                  : null}
              </FieldLabel>
            </div>
          )
        })}
      </RadioGroup>
      <FieldDescription id="departure-compensation-help">
        {salary.status === 'ready' && !monthlyAvailable
          ? 'თვის ხელფასის მიხედვით გამოთვლა მხოლოდ ფიქსირებული თვიური ხელფასისთვისაა. საჭიროების შემთხვევაში მიუთითეთ სხვა თანხა. '
          : null}
        {month
          ? `კომპენსაცია დაემატება ბოლო სამუშაო თვის (${month}) უწყისს. შემდეგ მისი შეცვლა ხელფასებში შეგიძლიათ.`
          : 'კომპენსაცია დაემატება ბოლო სამუშაო თვის უწყისს.'}
      </FieldDescription>
      <FieldError errors={errors} />
    </FieldSet>
  )
}

/** Typed compensation amount in lari, shown for the "another amount" choice. */
export function CompensationAmountField({
  value,
  isValid,
  errors,
  onChange,
  onBlur,
}: FieldState<string>) {
  return (
    <Field data-invalid={!isValid}>
      <FieldLabel htmlFor="departure-compensation">
        კომპენსაციის თანხა <span aria-hidden="true">*</span>
      </FieldLabel>
      <InputGroup>
        <InputGroupInput
          id="departure-compensation"
          inputMode="decimal"
          className="tabular-nums"
          placeholder="0.00"
          required
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          aria-invalid={!isValid}
          aria-describedby={
            isValid ? undefined : 'departure-compensation-error'
          }
        />
        <InputGroupAddon align="inline-end">
          <InputGroupText>₾</InputGroupText>
        </InputGroupAddon>
      </InputGroup>
      <FieldError id="departure-compensation-error" errors={errors} />
    </Field>
  )
}
