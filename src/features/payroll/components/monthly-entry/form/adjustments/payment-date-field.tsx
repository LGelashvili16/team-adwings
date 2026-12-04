import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldTitle,
} from '#/components/ui/field'
import { DatePicker } from '#/components/common/date-picker'
import { formatGeorgianDate } from '#/lib/date-format'
import type { MonthlyDetail } from '#/features/payroll/monthly.types'
import type { MonthlyEntryFormApi } from '../use-monthly-entry-form'

type PaymentStage = MonthlyDetail['defaultFineStage']

/**
 * Payment date of one stage. A paid stage shows its recorded date read-only;
 * otherwise the date can be picked, with the scheduled opening date as hint.
 */
export function PaymentDateField({
  form,
  stage,
  label,
  month,
  payments,
  paymentWindows,
}: {
  form: MonthlyEntryFormApi
  stage: PaymentStage
  label: string
  month: string
  payments: MonthlyDetail['payments']
  paymentWindows: MonthlyDetail['paymentWindows']
}) {
  const paid = payments.find((payment) => payment.stage === stage)
  const start = paymentWindows.find((window) => window.stage === stage)?.start
  const id = `monthly-${stage}-payment-date`

  if (paid) {
    return (
      <Field>
        <FieldTitle>{label}</FieldTitle>
        <time
          className="flex min-h-9 items-center rounded-lg border bg-muted/20 px-2.5 text-xs tabular-nums md:text-sm"
          dateTime={paid.paidOn}
        >
          {formatGeorgianDate(paid.paidOn)}
        </time>
      </Field>
    )
  }

  return (
    <form.Field name={`paymentDates.${stage}`}>
      {(date) => (
        <Field data-invalid={!date.state.meta.isValid}>
          <FieldLabel htmlFor={id}>{label}</FieldLabel>
          <DatePicker
            id={id}
            value={date.state.value}
            today={start ?? `${month}-01`}
            invalid={!date.state.meta.isValid}
            clearLabel="გადახდის თარიღის გასუფთავება"
            onBlur={date.handleBlur}
            onChange={date.handleChange}
          />
          {start && (!date.state.value || date.state.value < start) ? (
            <FieldDescription>
              გრაფიკით {formatGeorgianDate(start)}-დან
            </FieldDescription>
          ) : null}
          <FieldError id={`${id}-error`} errors={date.state.meta.errors} />
        </Field>
      )}
    </form.Field>
  )
}
