import { useRef, useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { useServerFn } from '@tanstack/react-start'
import { useQueryClient } from '@tanstack/react-query'
import { IconCalendarCog, IconCheck } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { Spinner } from '#/components/ui/spinner'
import { Textarea } from '#/components/ui/textarea'
import { correctLeaveSchema } from '../leave.schemas'
import type { CorrectLeaveInput } from '../leave.schemas'
import { correctLeaveDates } from '../leave.functions'
import { leaveKey } from '../leave.queries'
import { dayOffAllowanceKey } from '../day-off-allowance.queries'
import { kindLabels, lastLeaveDayNote } from '../leave.presentation'
import type { LeaveItem } from '../leave.types'
import { LeaveDateInput } from './leave-date-input'

/** Lets a reviewer change the dates of an approved request without reopening its approval. */
export function CorrectLeaveDialog({ item }: { item: LeaveItem }) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!pending) setOpen(value)
      }}
    >
      <DialogTrigger
        render={<Button variant="outline" depth="raised" size="sm" />}
      >
        შესწორება
      </DialogTrigger>
      <DialogContent
        ref={dialogRef}
        initialFocus={dialogRef}
        aria-describedby={undefined}
        showCloseButton={!pending}
        className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden rounded-2xl p-0 shadow-popover outline-none sm:max-w-lg"
      >
        <DialogHeader className="shrink-0 border-b border-border/60 px-4 py-3.5 pr-12 md:px-6 md:py-4">
          <DialogTitle className="flex items-center gap-2.5 text-card-title">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-muted/70 text-muted-foreground">
              <IconCalendarCog className="size-4" aria-hidden="true" />
            </span>
            თარიღების შესწორება
          </DialogTitle>
        </DialogHeader>
        {/* The popup unmounts when closed, so every opening starts from the saved dates. */}
        <CorrectLeaveForm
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

function CorrectLeaveForm({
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
  const save = useServerFn(correctLeaveDates)
  const client = useQueryClient()
  const [error, setError] = useState('')
  const singleDay = item.kind === 'day_off' || item.kind === 'early_leave'
  const defaultValues: CorrectLeaveInput = {
    id: item.id,
    revision: item.revision,
    startDate: item.startDate,
    endDate: item.endDate,
    reason: '',
  }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: correctLeaveSchema },
    onSubmit: async ({ value }) => {
      onPendingChange(true)
      setError('')
      try {
        const result = await save({ data: value })
        if (!result.ok) {
          setError(result.message)
          toast.error(result.message)
          return
        }
        toast.success('თარიღები შესწორებულია.')
        onClose()
        void client.invalidateQueries({ queryKey: leaveKey })
        void client.invalidateQueries({ queryKey: dayOffAllowanceKey })
      } catch {
        const message =
          'თარიღები ვერ შესწორდა. განაახლეთ სია და სცადეთ ხელახლა.'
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
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <FieldGroup className="min-h-0 flex-1 gap-4 overflow-y-auto p-4 md:p-6">
        <p className="rounded-xl border border-border/60 bg-muted/25 px-3.5 py-2.5 text-sm font-medium break-words text-foreground">
          {item.name} · {kindLabels[item.kind]}
        </p>
        <div className={singleDay ? 'grid gap-4' : 'grid gap-4 sm:grid-cols-2'}>
          {/* An open sick leave gets its last day from its own closing dialog. */}
          {(singleDay || item.endDate === null
            ? (['startDate'] as const)
            : (['startDate', 'endDate'] as const)
          ).map((name) => (
            <form.Field key={name} name={name}>
              {(field) => (
                <Field data-invalid={!field.state.meta.isValid}>
                  <FieldLabel htmlFor={`correct-${name}`}>
                    {singleDay
                      ? 'თარიღი'
                      : name === 'startDate'
                        ? 'დაწყება'
                        : 'დასრულება'}{' '}
                    <span aria-hidden="true">*</span>
                  </FieldLabel>
                  <LeaveDateInput
                    id={`correct-${name}`}
                    value={field.state.value ?? ''}
                    disabled={pending}
                    invalid={!field.state.meta.isValid}
                    onChange={(value) => {
                      field.handleChange(value)
                      if (singleDay) form.setFieldValue('endDate', value)
                    }}
                    onBlur={field.handleBlur}
                  />
                  <FieldError
                    id={`correct-${name}-error`}
                    errors={field.state.meta.errors}
                  />
                </Field>
              )}
            </form.Field>
          ))}
        </div>
        <form.Subscribe selector={(state) => state.values.endDate}>
          {(endDate) =>
            item.kind !== 'day_off' &&
            item.kind !== 'early_leave' &&
            item.endDate !== null ? (
              <Alert variant="info" role="status">
                <AlertDescription>
                  {lastLeaveDayNote(item.kind, endDate)}
                </AlertDescription>
                {item.kind === 'vacation' ? (
                  <AlertDescription>
                    შენახვისას შვებულების ნაშთი ახალი თარიღებით გადაითვლება.
                  </AlertDescription>
                ) : null}
              </Alert>
            ) : null
          }
        </form.Subscribe>
        <form.Field name="reason">
          {(field) => (
            <Field data-invalid={!field.state.meta.isValid}>
              <FieldLabel htmlFor="correct-reason">აღწერა</FieldLabel>
              <Textarea
                id="correct-reason"
                value={field.state.value}
                disabled={pending}
                onChange={(event) => field.handleChange(event.target.value)}
                onBlur={field.handleBlur}
                aria-invalid={!field.state.meta.isValid}
                aria-describedby="correct-reason-error"
              />
              <FieldError
                id="correct-reason-error"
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
      </FieldGroup>
      <DialogFooter className="m-0 shrink-0 border-t border-border/60 px-4 py-3.5 md:px-6 md:py-4">
        <Button
          type="button"
          variant="outline"
          depth="raised"
          className="w-full sm:w-auto"
          disabled={pending}
          onClick={onClose}
        >
          გაუქმება
        </Button>
        <Button
          type="submit"
          depth="raised"
          className="w-full sm:w-auto"
          disabled={pending}
          aria-busy={pending}
        >
          {pending ? (
            <Spinner data-icon="inline-start" aria-hidden="true" />
          ) : (
            <IconCheck data-icon="inline-start" aria-hidden="true" />
          )}
          შენახვა
        </Button>
      </DialogFooter>
    </form>
  )
}
