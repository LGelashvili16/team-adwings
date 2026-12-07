import { IconCalendarDollar } from '@tabler/icons-react'
import { Card, CardContent, CardHeader } from '#/components/ui/card'
import { FieldGroup } from '#/components/ui/field'
import { Separator } from '#/components/ui/separator'
import { compensationPayStage } from '#/features/payroll/monthly.rules'
import type { MonthlyDetail } from '#/features/payroll/monthly.types'
import type { MonthlyEntryFormApi } from '../use-monthly-entry-form'
import { FineStageSelect } from './fine-stage-select'
import { PaymentDateField } from './payment-date-field'

/**
 * When fines are deducted and bonuses or premiums are paid. Shown only while
 * the draft has adjustments; a fine paid with the salary uses that date.
 * Compensation follows the final salary unless that salary was already paid.
 */
export function PaymentScheduleCard({
  form,
  month,
  defaultFineStage,
  firstPaymentEnabled,
  payments,
  paymentWindows,
}: {
  form: MonthlyEntryFormApi
  month: string
  defaultFineStage: MonthlyDetail['defaultFineStage']
  firstPaymentEnabled: boolean
  payments: MonthlyDetail['payments']
  paymentWindows: MonthlyDetail['paymentWindows']
}) {
  const dateField = (
    stage: MonthlyDetail['defaultFineStage'],
    label: string,
  ) => (
    <PaymentDateField
      key={stage}
      form={form}
      stage={stage}
      label={label}
      month={month}
      payments={payments}
      paymentWindows={paymentWindows}
    />
  )

  const compensationWithSalary = compensationPayStage(payments) === 'salary'

  return (
    <form.Subscribe
      selector={({ values }) => ({
        fineStage: values.fineStage ?? defaultFineStage,
        hasFine: values.adjustments.some(({ kind }) => kind === 'fine'),
        hasCompensation: values.adjustments.some(
          ({ kind }) => kind === 'compensation',
        ),
        hasAdditions: values.adjustments.some(
          ({ kind }) =>
            kind === 'bonus' ||
            kind === 'premium' ||
            (kind === 'compensation' && !compensationWithSalary),
        ),
      })}
    >
      {({ fineStage, hasFine, hasCompensation, hasAdditions }) =>
        hasFine || hasAdditions || hasCompensation ? (
          <Card className="gap-0 overflow-hidden rounded-2xl py-0 shadow-card">
            <CardHeader className="border-b border-border/60 bg-muted/20 px-4 py-3">
              <h3 className="text-card-title flex items-center gap-2">
                <IconCalendarDollar
                  className="size-icon-md text-muted-foreground"
                  aria-hidden="true"
                />
                გადახდის გრაფიკი
              </h3>
            </CardHeader>
            <CardContent className="p-4">
              <FieldGroup className="gap-4">
                {hasFine ? (
                  <FieldGroup className="grid items-start gap-4 sm:has-[>:nth-child(2)]:grid-cols-2">
                    <FineStageSelect
                      form={form}
                      effectiveStage={fineStage}
                      firstPaymentEnabled={firstPaymentEnabled}
                    />
                    {fineStage === 'salary' || !hasAdditions
                      ? dateField(fineStage, 'ჯარიმის დაქვითვის თარიღი')
                      : null}
                  </FieldGroup>
                ) : null}
                {hasFine && hasAdditions ? <Separator /> : null}
                {hasAdditions
                  ? dateField(
                      'adjustments',
                      'ბონუსებისა და პრემიების გაცემის თარიღი',
                    )
                  : null}
                {hasCompensation ? (
                  <p className="text-sm text-muted-foreground">
                    {compensationWithSalary
                      ? 'კომპენსაცია გაიცემა საბოლოო ხელფასთან ერთად.'
                      : 'საბოლოო ხელფასი უკვე გაცემულია, ამიტომ კომპენსაცია ბონუსებთან და პრემიებთან ერთად გაიცემა.'}
                  </p>
                ) : null}
              </FieldGroup>
            </CardContent>
          </Card>
        ) : null
      }
    </form.Subscribe>
  )
}
