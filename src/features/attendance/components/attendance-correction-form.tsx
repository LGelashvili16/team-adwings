import type { z } from 'zod'
import { useForm } from '@tanstack/react-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useServerFn } from '@tanstack/react-start'
import { IconDeviceFloppy } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { Textarea } from '#/components/ui/textarea'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { Spinner } from '#/components/ui/spinner'
import { amendAttendance } from '../attendance.functions'
import { attendanceCorrectionSchema } from '../attendance.schemas'
import { formatAttendanceLocalInput } from '../attendance.rules'
import type { ReviewSession } from '../attendance.types'
import { AttendanceDateTimeField } from './attendance-date-time-field'

export function AttendanceCorrectionForm({
  session,
  close,
  onPending,
  onSaved,
}: {
  session: ReviewSession
  close: () => void
  onPending: (pending: boolean) => void
  onSaved?: () => void
}) {
  const call = useServerFn(amendAttendance)
  const client = useQueryClient()
  const running = session.endedAt === null
  const mutation = useMutation({
    mutationFn: (data: z.infer<typeof attendanceCorrectionSchema>) =>
      call({ data }),
    retry: false,
  })
  const defaultValues: z.input<typeof attendanceCorrectionSchema> = {
    sessionId: session.id,
    revision: session.revision,
    start: formatAttendanceLocalInput(session.startedAt, session.timezone),
    end: session.endedAt
      ? formatAttendanceLocalInput(session.endedAt, session.timezone)
      : '',
    reason: '',
  }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: attendanceCorrectionSchema },
    onSubmit: async ({ value }) => {
      onPending(true)
      const result = await mutation
        .mutateAsync(attendanceCorrectionSchema.parse(value))
        .catch(() => null)
      onPending(false)
      if (!result?.ok) {
        toast.error(
          result?.message ??
            'დროის შესწორება ვერ შეინახა. განაახლეთ მონაცემები.',
        )
        return
      }
      toast.success(
        value.end === ''
          ? 'დაწყების დრო შესწორებულია. სესია გრძელდება.'
          : 'დრო შესწორებულია. ჩანაწერი კვლავ განხილვის მოლოდინშია.',
      )
      close()
      onSaved?.()
      await Promise.all([
        client.invalidateQueries({ queryKey: ['team-attendance'] }),
        client.invalidateQueries({ queryKey: ['company-attendance-user'] }),
        client.invalidateQueries({
          queryKey: ['company-attendance-attention'],
        }),
        client.invalidateQueries({ queryKey: ['company-attendance-users'] }),
        client.invalidateQueries({ queryKey: ['company-timesheets'] }),
      ])
    },
  })
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <Card className="gap-0 overflow-hidden rounded-2xl py-0 shadow-card">
        <CardHeader className="border-b border-border/60 bg-muted/20 px-4 py-3 md:px-5">
          <CardTitle className="text-card-title">დროის შესწორება</CardTitle>
        </CardHeader>
        <CardContent className="p-4 md:p-5">
          <FieldGroup className="gap-group-gap">
            {(['start', 'end'] as const).map((name) => (
              <form.Field key={name} name={name}>
                {(field) => (
                  <AttendanceDateTimeField
                    id={`${name}-${session.id}`}
                    label={name === 'start' ? 'დაწყება' : 'დასრულება'}
                    dateLabel={
                      name === 'start' ? 'დაწყების თარიღი' : 'დასრულების თარიღი'
                    }
                    workDate={session.workDate}
                    fixedDate={name === 'start'}
                    disabled={mutation.isPending}
                    required={name === 'start' || !running}
                    description={
                      name === 'end' && running
                        ? 'სესია მიმდინარეა. თუ თანამშრომელი ჯერ კიდევ მუშაობს, დრო ცარიელი დატოვეთ.'
                        : undefined
                    }
                    value={field.state.value}
                    onChange={(value) =>
                      // A cleared time on the work date means no end again, not a broken one.
                      field.handleChange(
                        name === 'end' &&
                          running &&
                          value === `${session.workDate}T`
                          ? ''
                          : value,
                      )
                    }
                    onBlur={field.handleBlur}
                    invalid={!field.state.meta.isValid}
                    errors={field.state.meta.errors}
                  />
                )}
              </form.Field>
            ))}
            <form.Field name="reason">
              {(field) => (
                <Field data-invalid={!field.state.meta.isValid}>
                  <FieldLabel htmlFor={`correction-reason-${session.id}`}>
                    შესწორების მიზეზი
                  </FieldLabel>
                  <Textarea
                    id={`correction-reason-${session.id}`}
                    placeholder="მიუთითეთ შესწორების მიზეზი"
                    disabled={mutation.isPending}
                    aria-describedby={`correction-reason-${session.id}-error`}
                    value={field.state.value ?? ''}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={!field.state.meta.isValid}
                  />
                  <FieldError
                    id={`correction-reason-${session.id}-error`}
                    errors={field.state.meta.errors}
                  />
                </Field>
              )}
            </form.Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="flex-col-reverse justify-end gap-control-gap border-t border-border/60 bg-muted/15 px-4 py-3.5 sm:flex-row md:px-5">
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(pending) => (
              <>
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
                    <IconDeviceFloppy
                      data-icon="inline-start"
                      aria-hidden="true"
                    />
                  )}
                  შესწორების შენახვა
                </Button>
              </>
            )}
          </form.Subscribe>
        </CardFooter>
      </Card>
    </form>
  )
}
