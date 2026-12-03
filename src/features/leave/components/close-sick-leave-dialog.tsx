import { useRef, useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { IconCheck, IconFirstAidKit } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import { Spinner } from '#/components/ui/spinner'
import { Field, FieldLabel, FieldError } from '#/components/ui/field'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog'
import { closeSickLeaveSchema } from '../leave.schemas'
import { finishSickLeave } from '../leave.functions'
import { leaveKey } from '../leave.queries'
import { LeaveDateInput } from './leave-date-input'
import type { LeaveItem } from '../leave.types'

export function CloseSickLeaveDialog({ item }: { item: LeaveItem }) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const dialogRef = useRef<HTMLDivElement>(null)
  const client = useQueryClient()
  const form = useForm({
    defaultValues: { id: item.id, revision: item.revision, endDate: '' },
    validators: { onSubmit: closeSickLeaveSchema },
    onSubmit: async ({ value }) => {
      setPending(true)
      setError('')
      try {
        const result = await finishSickLeave({ data: value })
        if (!result.ok) {
          setError(result.message)
          toast.error(result.message)
          return
        }
        toast.success('ბიულეტენი დახურულია.')
        setOpen(false)
        await client.invalidateQueries({ queryKey: leaveKey })
      } catch {
        const message =
          'ბიულეტენი ვერ დაიხურა. განაახლეთ სია და სცადეთ ხელახლა.'
        setError(message)
        toast.error(message)
      } finally {
        setPending(false)
      }
    },
  })
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!pending) {
          setOpen(value)
          if (value) {
            form.reset()
            setError('')
          }
        }
      }}
    >
      <DialogTrigger
        render={<Button variant="outline" depth="raised" size="sm" />}
      >
        ბიულეტენის დახურვა
      </DialogTrigger>
      <DialogContent
        ref={dialogRef}
        initialFocus={dialogRef}
        aria-describedby={undefined}
        showCloseButton={!pending}
        className="gap-0 overflow-hidden rounded-2xl p-0 shadow-popover outline-none sm:max-w-md"
      >
        <DialogHeader className="border-b border-border/60 px-4 py-3.5 pr-12 md:px-6 md:py-4">
          <DialogTitle className="flex items-center gap-2.5 text-card-title">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-muted/70 text-muted-foreground">
              <IconFirstAidKit className="size-4" aria-hidden="true" />
            </span>
            ბიულეტენის დახურვა
          </DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col"
          onSubmit={(event) => {
            event.preventDefault()
            void form.handleSubmit()
          }}
        >
          <div className="flex flex-col gap-group-gap p-4 md:p-6">
            <form.Field name="endDate">
              {(field) => (
                <Field data-invalid={!field.state.meta.isValid}>
                  <FieldLabel htmlFor={`close-sick-${item.id}`}>
                    ბიულეტენის ბოლო დღე{' '}
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>
                  </FieldLabel>
                  <LeaveDateInput
                    id={`close-sick-${item.id}`}
                    value={field.state.value}
                    onChange={field.handleChange}
                    onBlur={field.handleBlur}
                    disabled={pending}
                    invalid={!field.state.meta.isValid}
                  />
                  <FieldError
                    id={`close-sick-${item.id}-error`}
                    errors={field.state.meta.errors}
                  />
                </Field>
              )}
            </form.Field>
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
          </div>
          <DialogFooter className="m-0 border-t border-border/60 px-4 py-3.5 md:px-6 md:py-4">
            <Button
              type="button"
              variant="outline"
              depth="raised"
              className="w-full sm:w-auto"
              disabled={pending}
              onClick={() => setOpen(false)}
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
              დასრულების შენახვა
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
