import { useState } from 'react'
import { IconAlertCircle } from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import type { MonthlyDetail } from '#/features/payroll/monthly.types'
import { AdjustmentList } from './adjustment-list'
import { useAdjustmentsForm } from './use-adjustments-form'

/** The surrounding sheet's footer submits this form through its id. */
export const ADJUSTMENTS_FORM_ID = 'payroll-adjustments-form'

/** Edits one employee's dated bonuses, premiums, compensations and fines for a month. */
export function AdjustmentsForm({
  actorId,
  month,
  userId,
  today,
  current: initialCurrent,
  onSaved,
  onPending,
}: {
  actorId: string
  month: string
  userId: string
  today: string
  current: MonthlyDetail['current']
  onSaved: () => void
  onPending: (value: boolean) => void
}) {
  // Keep the record the form opened with; a refetch must not change the
  // version this draft is saved against.
  const [current] = useState(initialCurrent)
  const { form, formRef, error, isSaving } = useAdjustmentsForm({
    actorId,
    month,
    userId,
    current,
    onSaved,
    onPending,
  })

  return (
    <form
      id={ADJUSTMENTS_FORM_ID}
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
        <AdjustmentList
          form={form}
          month={month}
          today={today}
          isSaving={isSaving}
        />
      </fieldset>
    </form>
  )
}
