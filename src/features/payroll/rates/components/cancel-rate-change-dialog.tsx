import { useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { IconTrash } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import { Spinner } from '#/components/ui/spinner'
import { Textarea } from '#/components/ui/textarea'
import { attendancePayrollKey } from '../../attendance-payroll.queries'
import { monthlyKey } from '../../monthly.queries'
import { withdrawPayrollRates } from '../payroll-rates.functions'
import { startsFromLabel } from '../payroll-rates.presentation'
import { payrollRatesKey } from '../payroll-rates.queries'
import { payrollRatesFormSchema } from '../payroll-rates.schemas'

const reasonSchema = payrollRatesFormSchema.pick({ reason: true })

/** Withdraws a change that has not been paid under yet. The change stays in history as cancelled. */
export function CancelRateChangeDialog({
  actorId,
  version,
  effectiveMonth,
  expectedVersion,
}: {
  actorId: string
  version: number
  effectiveMonth: string
  expectedVersion: number
}) {
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const mutation = useMutation({
    mutationFn: (reason: string) =>
      withdrawPayrollRates({ data: { version, reason, expectedVersion } }),
    retry: false,
  })
  const form = useForm({
    defaultValues: { reason: '' },
    validators: { onSubmit: reasonSchema },
    onSubmit: async ({ value }) => {
      try {
        const result = await mutation.mutateAsync(value.reason)
        if (!result.ok) {
          toast.error(result.message)
          return
        }
        setOpen(false)
        form.reset()
        await Promise.all([
          client.invalidateQueries({ queryKey: payrollRatesKey }),
          client.invalidateQueries({ queryKey: monthlyKey(actorId) }),
          client.invalidateQueries({ queryKey: attendancePayrollKey(actorId) }),
        ])
        toast.success('ცვლილება გაუქმდა.')
      } catch {
        toast.error('ცვლილება ვერ გაუქმდა. სცადეთ ხელახლა.')
      }
    },
  })

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!form.state.isSubmitting) setOpen(next)
      }}
    >
      <Button
        type="button"
        size="sm"
        variant="outline"
        depth="raised"
        onClick={() => setOpen(true)}
      >
        <IconTrash data-icon="inline-start" aria-hidden="true" />
        გაუქმება
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>ცვლილების გაუქმება</DialogTitle>
          <DialogDescription>
            {startsFromLabel(effectiveMonth)} დაგეგმილი წესები აღარ იმოქმედებს.
            ისტორიაში ჩანაწერი დარჩება.
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void form.handleSubmit()
          }}
        >
          <form.Field name="reason">
            {(field) => {
              const invalid = !field.state.meta.isValid
              return (
                <Field data-invalid={invalid}>
                  <FieldLabel htmlFor={`cancel-rate-${version}`}>
                    მიზეზი
                    <span className="font-normal text-muted-foreground">
                      (არასავალდებულო)
                    </span>
                  </FieldLabel>
                  <Textarea
                    id={`cancel-rate-${version}`}
                    rows={3}
                    maxLength={500}
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={invalid}
                    aria-describedby={
                      invalid ? `cancel-rate-${version}-error` : undefined
                    }
                  />
                  <FieldError
                    id={`cancel-rate-${version}-error`}
                    errors={field.state.meta.errors}
                  />
                </Field>
              )
            }}
          </form.Field>
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(pending) => (
              <DialogFooter>
                <DialogClose
                  render={
                    <Button
                      type="button"
                      variant="outline"
                      depth="raised"
                      disabled={pending}
                    />
                  }
                >
                  დახურვა
                </DialogClose>
                <Button
                  type="submit"
                  variant="destructive"
                  depth="raised"
                  disabled={pending}
                  aria-busy={pending}
                >
                  {pending ? (
                    <Spinner data-icon="inline-start" aria-hidden="true" />
                  ) : (
                    <IconTrash data-icon="inline-start" aria-hidden="true" />
                  )}
                  გაუქმება
                </Button>
              </DialogFooter>
            )}
          </form.Subscribe>
        </form>
      </DialogContent>
    </Dialog>
  )
}
