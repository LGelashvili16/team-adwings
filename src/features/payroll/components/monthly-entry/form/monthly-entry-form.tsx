import { useState } from 'react'
import type { ReactNode } from 'react'
import { IconAlertCircle, IconDeviceFloppy } from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import { Spinner } from '#/components/ui/spinner'
import { TabsContent } from '#/components/ui/tabs'
import type {
  MonthlyDetail,
  MonthlySource,
} from '#/features/payroll/monthly.types'
import { AdjustmentList } from './adjustments/adjustment-list'
import { PaymentScheduleCard } from './adjustments/payment-schedule-card'
import { paidBaseMinor } from './monthly-entry-form.rules'
import type { MonthlyEntrySection } from './monthly-entry-form.rules'
import { BaseReviewAlert } from './salary/base-review-alert'
import { MonthlyTotalPreview } from './salary/monthly-total-preview'
import { SalaryFields } from './salary/salary-fields'
import { SalarySourceCard } from './salary/salary-source-card'
import { useMonthlyEntryForm } from './use-monthly-entry-form'

/**
 * Edits one employee's monthly record. Without a salary `source` only the
 * adjustments are editable. With `tabs`, the salary and adjustments sections
 * render as tab panels of the surrounding sheet and its footer submits the
 * form through the `monthly-entry-form` id.
 */
export function MonthlyEntryForm({
  actorId,
  month,
  userId,
  source: initialSource,
  current: initialCurrent,
  baseNeedsReview = false,
  suggestedBaseMinor = null,
  onSaved,
  onPending,
  showSubmit = true,
  firstPaymentEnabled = false,
  firstAlreadyPaid = false,
  defaultFineStage = 'salary',
  paymentWindows = [],
  payments = [],
  tabs,
}: {
  actorId: string
  month: string
  userId: string
  source: MonthlySource | null
  current: MonthlyDetail['current']
  baseNeedsReview?: boolean
  suggestedBaseMinor?: number | null
  onSaved: () => void
  onPending: (value: boolean) => void
  showSubmit?: boolean
  firstPaymentEnabled?: boolean
  firstAlreadyPaid?: boolean
  defaultFineStage?: MonthlyDetail['defaultFineStage']
  paymentWindows?: MonthlyDetail['paymentWindows']
  payments?: MonthlyDetail['payments']
  tabs?: {
    onInvalid: (section: MonthlyEntrySection) => void
    salaryAction?: (hasUnsavedChanges: boolean) => ReactNode
    salaryFooter?: ReactNode
  }
}) {
  // Keep the record the form opened with; a refetch must not change the
  // version this draft is saved against.
  const [{ source, current }] = useState(() => ({
    source: initialSource,
    current: initialCurrent,
  }))
  const paidBase = paidBaseMinor(payments)
  const canEditFirstPayment =
    firstPaymentEnabled &&
    source?.salary.kind === 'monthly' &&
    !firstAlreadyPaid
  const { form, formRef, error, isSaving } = useMonthlyEntryForm({
    actorId,
    month,
    userId,
    source,
    current,
    payments,
    paymentWindows,
    suggestedBaseMinor,
    canEditFirstPayment,
    onInvalidSection: tabs?.onInvalid,
    onSaved,
    onPending,
  })

  const panel = (section: MonthlyEntrySection, content: ReactNode) =>
    tabs ? (
      <TabsContent
        value={section}
        keepMounted
        className="flex flex-col gap-4 data-hidden:hidden"
      >
        {content}
      </TabsContent>
    ) : (
      content
    )
  const salaryAction = tabs?.salaryAction

  return (
    <form
      id="monthly-entry-form"
      ref={formRef}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
      className="flex flex-col gap-5"
    >
      {error ? (
        <Alert variant="destructive">
          <IconAlertCircle aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <fieldset disabled={isSaving} className="flex min-w-0 flex-col gap-5">
        {panel(
          'salary',
          <>
            {salaryAction ? (
              <form.Subscribe selector={(state) => !state.isDefaultValue}>
                {(hasUnsavedChanges) => salaryAction(hasUnsavedChanges)}
              </form.Subscribe>
            ) : null}
            {source ? (
              <>
                <SalarySourceCard source={source} />
                {baseNeedsReview || source.requiresBaseConfirmation ? (
                  <BaseReviewAlert baseNeedsReview={baseNeedsReview} />
                ) : null}
                <SalaryFields
                  form={form}
                  source={source}
                  salaryPaid={paidBase !== null}
                  isSaving={isSaving}
                  firstPaymentEnabled={firstPaymentEnabled}
                  canEditFirstPayment={canEditFirstPayment}
                />
                <MonthlyTotalPreview
                  form={form}
                  source={source}
                  paidBase={paidBase}
                />
              </>
            ) : null}
            {tabs?.salaryFooter}
          </>,
        )}
        {panel(
          'adjustments',
          <>
            <AdjustmentList form={form} isSaving={isSaving} />
            <PaymentScheduleCard
              form={form}
              month={month}
              defaultFineStage={defaultFineStage}
              firstPaymentEnabled={firstPaymentEnabled}
              payments={payments}
              paymentWindows={paymentWindows}
            />
          </>,
        )}
      </fieldset>
      {showSubmit ? (
        <Button
          type="submit"
          depth="raised"
          disabled={isSaving}
          aria-busy={isSaving}
        >
          {isSaving ? (
            <Spinner data-icon="inline-start" aria-hidden="true" />
          ) : (
            <IconDeviceFloppy aria-hidden="true" data-icon="inline-start" />
          )}
          ჩანაწერის შენახვა
        </Button>
      ) : null}
    </form>
  )
}
