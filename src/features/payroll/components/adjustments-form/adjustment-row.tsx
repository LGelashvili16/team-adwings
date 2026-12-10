import { IconTrash } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { FieldError } from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '#/components/ui/input-group'
import { Textarea } from '#/components/ui/textarea'
import { DatePicker } from '#/components/common/date-picker'
import { monthlyBounds } from '#/features/payroll/monthly.rules'
import type { AdjustmentsFormApi } from './use-adjustments-form'

/**
 * Wide-screen grid shared by a line and its column headings: date, amount, note and remove.
 * Phones stack the line instead (date and remove, then amount and note) with a label on each
 * field, because a full Georgian date does not fit beside the amount.
 */
export const adjustmentRowGrid =
  'sm:grid-cols-[12rem_7.5rem_minmax(0,1fr)_auto]'

/** Visible on phones, where the column headings are hidden; always part of the accessible name. */
const fieldLabelClass = 'text-caption sm:sr-only'

/**
 * One line of a kind's section: date, amount and an optional note. The date places the line in
 * the first (1-15) or second half of the month. The kind is fixed by the section it sits in.
 */
export function AdjustmentRow({
  form,
  month,
  index,
  label,
  onRemove,
}: {
  form: AdjustmentsFormApi
  month: string
  index: number
  /** Names the line for assistive technology, for example "ბონუსი 2". */
  label: string
  onRemove: () => void
}) {
  const { start, end } = monthlyBounds(month)
  const dateId = `adjustment-date-${index}`
  const amountId = `adjustment-amount-${index}`
  const reasonId = `adjustment-reason-${index}`

  return (
    <div
      role="group"
      aria-label={label}
      // Stacked lines on phones need a rule to keep them apart.
      className="flex flex-col not-first:border-t not-first:pt-3 sm:not-first:border-0 sm:not-first:pt-0"
    >
      <div
        className={`grid grid-cols-[7rem_minmax(0,1fr)_auto] items-start gap-x-2 gap-y-2.5 ${adjustmentRowGrid}`}
      >
        <form.Field name={`adjustments[${index}].date`}>
          {(item) => (
            <div className="col-span-2 col-start-1 row-start-1 flex min-w-0 flex-col gap-1 sm:col-span-1">
              <label htmlFor={dateId} className={fieldLabelClass}>
                <span className="sr-only">{label}:</span> თარიღი
              </label>
              <DatePicker
                id={dateId}
                value={item.state.value}
                today={start}
                minimum={start}
                maximum={end}
                required
                invalid={!item.state.meta.isValid}
                clearLabel={`${label}: თარიღის გასუფთავება`}
                onBlur={item.handleBlur}
                onChange={item.handleChange}
              />
              <FieldError
                id={`${dateId}-error`}
                errors={item.state.meta.errors}
              />
            </div>
          )}
        </form.Field>
        <form.Field name={`adjustments[${index}].amount`}>
          {(item) => (
            <div className="col-start-1 row-start-2 flex min-w-0 flex-col gap-1 sm:col-start-2 sm:row-start-1">
              <label htmlFor={amountId} className={fieldLabelClass}>
                <span className="sr-only">{label}:</span> თანხა{' '}
                <span className="sr-only">ლარში</span>
              </label>
              <InputGroup>
                <InputGroupInput
                  id={amountId}
                  inputMode="decimal"
                  placeholder="0.00"
                  className="tabular-nums"
                  required
                  value={item.state.value}
                  onBlur={item.handleBlur}
                  onChange={(event) => item.handleChange(event.target.value)}
                  aria-invalid={!item.state.meta.isValid}
                  aria-describedby={
                    item.state.meta.isValid ? undefined : `${amountId}-error`
                  }
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupText>₾</InputGroupText>
                </InputGroupAddon>
              </InputGroup>
              <FieldError
                id={`${amountId}-error`}
                errors={item.state.meta.errors}
              />
            </div>
          )}
        </form.Field>
        <form.Field name={`adjustments[${index}].reason`}>
          {(item) => (
            <div className="col-span-2 col-start-2 row-start-2 flex min-w-0 flex-col gap-1 sm:col-span-1 sm:col-start-3 sm:row-start-1">
              <label htmlFor={reasonId} className={fieldLabelClass}>
                <span className="sr-only">{label}:</span> შენიშვნა
              </label>
              <Textarea
                id={reasonId}
                rows={1}
                className="min-h-9 resize-none py-1.5"
                maxLength={500}
                value={item.state.value}
                onBlur={item.handleBlur}
                onChange={(event) => item.handleChange(event.target.value)}
                aria-invalid={!item.state.meta.isValid}
                aria-describedby={
                  item.state.meta.isValid ? undefined : `${reasonId}-error`
                }
              />
              <FieldError
                id={`${reasonId}-error`}
                errors={item.state.meta.errors}
              />
            </div>
          )}
        </form.Field>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          // On phones it sits beside the date, below that field's label.
          className="col-start-3 row-start-1 self-end text-muted-foreground hover:text-destructive sm:col-start-4 sm:self-start"
          aria-label={`${label}: წაშლა`}
          onClick={onRemove}
        >
          <IconTrash aria-hidden="true" />
        </Button>
      </div>
    </div>
  )
}
