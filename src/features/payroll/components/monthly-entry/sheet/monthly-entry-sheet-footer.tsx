import { IconDeviceFloppy } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { SheetFooter } from '#/components/ui/sheet'
import { Spinner } from '#/components/ui/spinner'

/** Cancel and save; save submits the form by its `monthly-entry-form` id. */
export function MonthlyEntrySheetFooter({
  pending,
  onCancel,
}: {
  pending: boolean
  onCancel: () => void
}) {
  return (
    <SheetFooter className="shrink-0 flex-row justify-end gap-control-gap border-t border-border/60 bg-card p-4 sm:px-6">
      <Button
        type="button"
        variant="outline"
        depth="raised"
        onClick={onCancel}
        disabled={pending}
      >
        გაუქმება
      </Button>
      <Button
        type="submit"
        depth="raised"
        form="monthly-entry-form"
        disabled={pending}
        aria-busy={pending}
      >
        {pending ? (
          <Spinner data-icon="inline-start" aria-hidden="true" />
        ) : (
          <IconDeviceFloppy aria-hidden="true" data-icon="inline-start" />
        )}
        ჩანაწერის შენახვა
      </Button>
    </SheetFooter>
  )
}
