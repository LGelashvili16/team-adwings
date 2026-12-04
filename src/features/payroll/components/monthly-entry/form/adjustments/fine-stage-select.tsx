import { Field, FieldDescription, FieldLabel } from '#/components/ui/field'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { payStageLabel } from '#/features/payroll/payroll-settings.schemas'
import type { MonthlyDetail } from '#/features/payroll/monthly.types'
import type { MonthlyEntryFormApi } from '../use-monthly-entry-form'

/** "default" in the select means: follow the company payment schedule (null). */
const DEFAULT_OPTION = 'default'

/** Chooses the payment stage a fine is deducted from. */
export function FineStageSelect({
  form,
  effectiveStage,
  firstPaymentEnabled,
}: {
  form: MonthlyEntryFormApi
  /** The chosen stage, or the schedule's default when none is chosen. */
  effectiveStage: MonthlyDetail['defaultFineStage']
  firstPaymentEnabled: boolean
}) {
  return (
    <form.Field name="fineStage">
      {(field) => (
        <Field>
          <FieldLabel htmlFor="monthly-fine-stage">
            ჯარიმის დაქვითვის ეტაპი
          </FieldLabel>
          <Select
            value={field.state.value ?? DEFAULT_OPTION}
            onValueChange={(value) => {
              if (value === DEFAULT_OPTION) field.handleChange(null)
              else if (value === 'salary' || value === 'adjustments')
                field.handleChange(value)
            }}
          >
            <SelectTrigger
              id="monthly-fine-stage"
              className="w-full"
              aria-describedby={
                field.state.value === null
                  ? 'monthly-default-fine-stage'
                  : undefined
              }
            >
              <SelectValue>
                {payStageLabel(effectiveStage, firstPaymentEnabled)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value={DEFAULT_OPTION}>
                  გრაფიკის მიხედვით
                </SelectItem>
                <SelectItem value="salary">
                  {payStageLabel('salary', firstPaymentEnabled)}
                </SelectItem>
                <SelectItem value="adjustments">
                  {payStageLabel('adjustments', firstPaymentEnabled)}
                </SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
          {field.state.value === null ? (
            <FieldDescription id="monthly-default-fine-stage">
              გრაფიკის მიხედვით
            </FieldDescription>
          ) : null}
        </Field>
      )}
    </form.Field>
  )
}
