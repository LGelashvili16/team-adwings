import { IconTrash } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Textarea } from '#/components/ui/textarea'
import { monthlyAdjustmentLabels } from '#/features/payroll/monthly.rules'
import { monthlyAdjustmentSchema } from '#/features/payroll/monthly.schemas'
import { DecimalInputField } from '#/features/payroll/components/shared/decimal-input-field'
import type { MonthlyEntryFormApi } from '../use-monthly-entry-form'

const adjustmentKinds = monthlyAdjustmentSchema.shape.kind.options

/** One bonus, premium or fine: kind, amount and note. A fine requires a note. */
export function AdjustmentRow({
  form,
  index,
  onRemove,
}: {
  form: MonthlyEntryFormApi
  index: number
  onRemove: () => void
}) {
  return (
    <form.Subscribe
      selector={(state) => state.values.adjustments[index]?.kind === 'fine'}
    >
      {(fine) => (
        <FieldGroup
          data-fine={fine || undefined}
          className="gap-3 rounded-2xl border bg-card p-3.5 shadow-card data-[fine=true]:border-destructive/20 data-[fine=true]:bg-destructive/5 sm:p-4"
        >
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)_auto] items-start gap-2 sm:gap-3">
            <form.Field name={`adjustments[${index}].kind`}>
              {(item) => (
                <Field className="min-w-0">
                  <FieldLabel htmlFor={`monthly-kind-${index}`}>
                    ტიპი <span aria-hidden="true">*</span>
                  </FieldLabel>
                  <Select
                    value={item.state.value}
                    onValueChange={(value) => {
                      const kind =
                        monthlyAdjustmentSchema.shape.kind.safeParse(value)
                      if (kind.success) item.handleChange(kind.data)
                    }}
                  >
                    <SelectTrigger
                      id={`monthly-kind-${index}`}
                      aria-required="true"
                      className="w-full"
                    >
                      <SelectValue>
                        {monthlyAdjustmentLabels[item.state.value]}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {adjustmentKinds.map((kind) => (
                          <SelectItem key={kind} value={kind}>
                            {monthlyAdjustmentLabels[kind]}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              )}
            </form.Field>
            <form.Field name={`adjustments[${index}].amount`}>
              {(item) => (
                <DecimalInputField
                  id={`monthly-amount-${index}`}
                  label="თანხა ლარში"
                  required
                  value={item.state.value}
                  isValid={item.state.meta.isValid}
                  errors={item.state.meta.errors}
                  onChange={item.handleChange}
                  onBlur={item.handleBlur}
                />
              )}
            </form.Field>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="mt-7 text-muted-foreground hover:text-destructive"
              aria-label={`ჩანაწერის წაშლა ${index + 1}`}
              onClick={onRemove}
            >
              <IconTrash aria-hidden="true" />
            </Button>
          </div>
          <form.Field name={`adjustments[${index}].reason`}>
            {(item) => (
              <Field data-invalid={!item.state.meta.isValid}>
                <FieldLabel htmlFor={`monthly-reason-${index}`}>
                  შენიშვნა {fine ? <span aria-hidden="true">*</span> : null}
                </FieldLabel>
                <Textarea
                  id={`monthly-reason-${index}`}
                  className="min-h-12"
                  required={fine}
                  maxLength={500}
                  value={item.state.value}
                  onBlur={item.handleBlur}
                  onChange={(event) => item.handleChange(event.target.value)}
                  aria-invalid={!item.state.meta.isValid}
                  aria-describedby={
                    !item.state.meta.isValid
                      ? `monthly-reason-${index}-error`
                      : undefined
                  }
                />
                <FieldError
                  id={`monthly-reason-${index}-error`}
                  errors={item.state.meta.errors}
                />
              </Field>
            )}
          </form.Field>
        </FieldGroup>
      )}
    </form.Subscribe>
  )
}
