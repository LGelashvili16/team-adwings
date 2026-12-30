import { useRef, useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { useServerFn } from '@tanstack/react-start'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import { Spinner } from '#/components/ui/spinner'
import { Textarea } from '#/components/ui/textarea'
import { dayOffAllowanceKey } from '../day-off-allowance.queries'
import { revokeApprovedLeave } from '../leave.functions'
import {
  approvedCancellationEffects,
  formatLeaveDate,
  kindLabels,
} from '../leave.presentation'
import { leaveKey } from '../leave.queries'
import { cancelApprovedLeaveSchema } from '../leave.schemas'
import type { CancelApprovedLeaveInput } from '../leave.schemas'
import type { LeaveItem } from '../leave.types'

/** Lets a reviewer cancel an approved one-day request, with an optional description. */
export function CancelApprovedLeaveDialog({ item }: { item: LeaveItem }) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!pending) setOpen(next)
      }}
    >
      <DialogTrigger
        render={<Button size="sm" variant="destructive" depth="raised" />}
      >
        გაუქმება
      </DialogTrigger>
      <DialogContent
        ref={dialogRef}
        initialFocus={dialogRef}
        showCloseButton={!pending}
        className="rounded-2xl shadow-popover outline-none"
      >
        <DialogHeader>
          <DialogTitle className="text-card-title">
            დამტკიცებული მოთხოვნის გაუქმება
          </DialogTitle>
          <DialogDescription className="text-body">
            {item.name} · {kindLabels[item.kind]},{' '}
            {formatLeaveDate(item.startDate)}
          </DialogDescription>
        </DialogHeader>
        {/* The popup unmounts when closed, so every opening starts empty. */}
        <CancelApprovedLeaveForm
          key={item.revision}
          item={item}
          pending={pending}
          onPendingChange={setPending}
          onClose={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

function CancelApprovedLeaveForm({
  item,
  pending,
  onPendingChange,
  onClose,
}: {
  item: LeaveItem
  pending: boolean
  onPendingChange: (pending: boolean) => void
  onClose: () => void
}) {
  const revoke = useServerFn(revokeApprovedLeave)
  const client = useQueryClient()
  const [error, setError] = useState('')
  const defaultValues: CancelApprovedLeaveInput = {
    id: item.id,
    revision: item.revision,
    reason: '',
  }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: cancelApprovedLeaveSchema },
    onSubmit: async ({ value }) => {
      onPendingChange(true)
      setError('')
      try {
        const result = await revoke({ data: value })
        if (!result.ok) {
          setError(result.message)
          toast.error(result.message)
          return
        }
        toast.success('მოთხოვნა გაუქმებულია.')
        onClose()
        void client.invalidateQueries({ queryKey: leaveKey })
        void client.invalidateQueries({ queryKey: dayOffAllowanceKey })
      } catch {
        const message = 'მოთხოვნა ვერ გაუქმდა. განაახლეთ სია და სცადეთ ხელახლა.'
        setError(message)
        toast.error(message)
      } finally {
        onPendingChange(false)
      }
    },
  })
  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      {item.kind === 'early_leave' ? null : (
        <Alert variant="info" role="status">
          <AlertDescription>
            {approvedCancellationEffects[item.kind]}
          </AlertDescription>
        </Alert>
      )}
      <form.Field name="reason">
        {(field) => (
          <Field data-invalid={!field.state.meta.isValid}>
            <FieldLabel htmlFor="cancel-approved-reason">აღწერა</FieldLabel>
            <Textarea
              id="cancel-approved-reason"
              value={field.state.value}
              disabled={pending}
              onChange={(event) => field.handleChange(event.target.value)}
              onBlur={field.handleBlur}
              aria-invalid={!field.state.meta.isValid}
              aria-describedby="cancel-approved-reason-error"
            />
            <FieldError
              id="cancel-approved-reason-error"
              errors={field.state.meta.errors}
            />
          </Field>
        )}
      </form.Field>
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          depth="raised"
          className="w-full sm:w-auto"
          disabled={pending}
          onClick={onClose}
        >
          დატოვება
        </Button>
        <Button
          type="submit"
          variant="destructive"
          depth="raised"
          className="w-full sm:w-auto"
          disabled={pending}
          aria-busy={pending}
        >
          {pending ? (
            <Spinner data-icon="inline-start" aria-hidden="true" />
          ) : null}
          მოთხოვნის გაუქმება
        </Button>
      </DialogFooter>
    </form>
  )
}
