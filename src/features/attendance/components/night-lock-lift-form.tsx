import type { z } from 'zod'
import { useForm } from '@tanstack/react-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useServerFn } from '@tanstack/react-start'
import { IconLockOpen } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import { Textarea } from '#/components/ui/textarea'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '#/components/ui/field'
import { Spinner } from '#/components/ui/spinner'
import { liftAttendanceNightLock } from '../attendance.functions'
import { attendanceNightLockLiftSchema } from '../attendance.schemas'
import type { NightLock } from '../attendance.types'

/** HR lifts a night clock-out lock early, optionally with a reason. */
export function NightLockLiftForm({
  lock,
  close,
  onPending,
}: {
  lock: NightLock
  close: () => void
  onPending: (pending: boolean) => void
}) {
  const call = useServerFn(liftAttendanceNightLock)
  const client = useQueryClient()
  const mutation = useMutation({
    mutationFn: (data: z.infer<typeof attendanceNightLockLiftSchema>) =>
      call({ data }),
    retry: false,
  })
  const form = useForm({
    defaultValues: {
      lockId: lock.id,
      sessionId: lock.sessionId,
      reason: '',
    } satisfies z.input<typeof attendanceNightLockLiftSchema>,
    validators: { onSubmit: attendanceNightLockLiftSchema },
    onSubmit: async ({ value }) => {
      onPending(true)
      const result = await mutation
        .mutateAsync(attendanceNightLockLiftSchema.parse(value))
        .catch(() => null)
      onPending(false)
      if (!result?.ok) {
        toast.error(
          result?.message ?? 'შეზღუდვა ვერ მოიხსნა. განაახლეთ მონაცემები.',
        )
        return
      }
      toast.success('შეზღუდვა მოიხსნა. თანამშრომელს შეუძლია მუშაობის დაწყება.')
      close()
      await Promise.all([
        client.invalidateQueries({ queryKey: ['company-attendance-user'] }),
        client.invalidateQueries({ queryKey: ['company-attendance-users'] }),
      ])
    },
  })
  const fieldId = `night-lock-reason-${lock.id}`
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
      className="flex flex-col gap-section-gap"
    >
      <form.Field name="reason">
        {(field) => (
          <Field data-invalid={!field.state.meta.isValid}>
            <FieldLabel htmlFor={fieldId}>
              მოხსნის მიზეზი{' '}
              <span className="font-normal text-muted-foreground">
                (არასავალდებულო)
              </span>
            </FieldLabel>
            <Textarea
              id={fieldId}
              placeholder="მაგალითად: ღამის გამოძახება ობიექტზე"
              disabled={mutation.isPending}
              aria-describedby={`${fieldId}-description ${fieldId}-error`}
              value={field.state.value}
              onChange={(event) => field.handleChange(event.target.value)}
              onBlur={field.handleBlur}
              aria-invalid={!field.state.meta.isValid}
            />
            <FieldDescription id={`${fieldId}-description`}>
              ცარიელის დატოვებისას ისტორიაში ავტომატური შენიშვნა ჩაიწერება.
            </FieldDescription>
            <FieldError
              id={`${fieldId}-error`}
              errors={field.state.meta.errors}
            />
          </Field>
        )}
      </form.Field>
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(pending) => (
          <div className="flex flex-col-reverse justify-end gap-control-gap sm:flex-row">
            <Button
              type="button"
              variant="outline"
              depth="raised"
              className="w-full sm:w-auto"
              onClick={close}
              disabled={pending}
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
                <IconLockOpen data-icon="inline-start" aria-hidden="true" />
              )}
              შეზღუდვის მოხსნა
            </Button>
          </div>
        )}
      </form.Subscribe>
    </form>
  )
}
