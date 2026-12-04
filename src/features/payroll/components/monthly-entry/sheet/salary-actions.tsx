import type { ReactNode, Ref } from 'react'
import { IconWallet } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'

/**
 * Pay and remove actions above the editable salary section. Paying is blocked
 * while the form has unsaved changes, so a payment never uses stale amounts.
 */
export function SalaryActions({
  canPay,
  paymentButtonRef,
  hasUnsavedChanges,
  pending,
  onPay,
  removeAction,
}: {
  canPay: boolean
  paymentButtonRef: Ref<HTMLButtonElement>
  hasUnsavedChanges: boolean
  pending: boolean
  onPay: () => void
  removeAction: ReactNode
}) {
  return (
    <div className="flex flex-col items-start gap-2">
      <div className="flex w-full flex-wrap items-center gap-2">
        {canPay ? (
          <Button
            ref={paymentButtonRef}
            type="button"
            variant="outline"
            depth="raised"
            className="max-sm:only:w-full"
            disabled={pending || hasUnsavedChanges}
            onClick={onPay}
          >
            <IconWallet aria-hidden="true" data-icon="inline-start" />
            ხელფასის გაცემა
          </Button>
        ) : null}
        {removeAction}
      </div>
      {canPay && hasUnsavedChanges ? (
        <p className="text-sm text-muted-foreground">
          ხელფასის გაცემამდე შეინახეთ ცვლილებები.
        </p>
      ) : null}
    </div>
  )
}
