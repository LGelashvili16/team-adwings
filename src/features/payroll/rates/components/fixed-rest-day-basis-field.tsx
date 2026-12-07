import {
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '#/components/ui/field'
import { RadioGroup, RadioGroupItem } from '#/components/ui/radio-group'
import { fixedRestDayBases } from '../payroll-rates.rules'
import {
  fixedRestDayBasisDescriptions,
  fixedRestDayBasisLabels,
} from '../payroll-rates.presentation'
import type { PayrollRatesForm } from '../hooks/use-payroll-rates-form'
import type { FixedRestDayBasis } from '../payroll-rates.rules'

function isBasis(value: unknown): value is FixedRestDayBasis {
  return fixedRestDayBases.some((basis) => basis === value)
}

/** Chooses whether the fixed-salary rest-day bonus pays a whole day or each hour worked. */
export function FixedRestDayBasisField({
  form,
  baseline,
}: {
  form: PayrollRatesForm
  baseline: FixedRestDayBasis
}) {
  return (
    <form.Field name="rules.fixedRestDayBasis">
      {(field) => {
        const changed = field.state.value !== baseline
        return (
          <FieldSet className="min-w-0 gap-2 @lg:col-span-2">
            <FieldLegend id="rate-fixed-rest-day-basis" variant="label">
              ფიქსირებული ხელფასის ბონუსის გამოთვლა
            </FieldLegend>
            <RadioGroup
              aria-labelledby="rate-fixed-rest-day-basis"
              aria-describedby="rate-fixed-rest-day-basis-help"
              value={field.state.value}
              onValueChange={(value) => {
                if (isBasis(value)) field.handleChange(value)
              }}
              className="grid-cols-1 @lg:grid-cols-2"
            >
              {fixedRestDayBases.map((basis) => (
                <div
                  key={basis}
                  className="relative flex min-w-0 items-start gap-2.5 rounded-lg border bg-muted/20 p-3 has-data-checked:border-primary/40 has-data-checked:bg-accent/55"
                >
                  <RadioGroupItem
                    id={`rate-fixed-rest-day-basis-${basis}`}
                    value={basis}
                    className="z-10 mt-0.5"
                  />
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <FieldLabel
                      htmlFor={`rate-fixed-rest-day-basis-${basis}`}
                      className="cursor-pointer text-sm after:absolute after:inset-0"
                    >
                      {fixedRestDayBasisLabels[basis]}
                    </FieldLabel>
                    <span className="text-caption text-muted-foreground">
                      {fixedRestDayBasisDescriptions[basis]}
                    </span>
                  </div>
                </div>
              ))}
            </RadioGroup>
            <FieldDescription id="rate-fixed-rest-day-basis-help">
              {changed
                ? `ამჟამად: ${fixedRestDayBasisLabels[baseline]}`
                : 'ეხება მხოლოდ თანამშრომლებს, ვისაც დასვენების დღის ბონუსი ჩართული აქვს.'}
            </FieldDescription>
          </FieldSet>
        )
      }}
    </form.Field>
  )
}
