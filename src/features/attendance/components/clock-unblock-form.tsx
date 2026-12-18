import type { z } from 'zod'
import { useForm } from '@tanstack/react-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useServerFn } from '@tanstack/react-start'
import { IconClockOff, IconLockOpen } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import { Switch } from '#/components/ui/switch'
import { Textarea } from '#/components/ui/textarea'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { Spinner } from '#/components/ui/spinner'
import { unblockAttendanceClock } from '../attendance.functions'
import { attendanceClockUnblockSchema } from '../attendance.schemas'
import {
  formatAttendanceDateTime,
  formatAttendanceLocalInput,
} from '../attendance.rules'
import type { ClockBlock } from '../attendance.types'
import { AttendanceDateTimeField } from './attendance-date-time-field'

/** HR confirms the real end of the blocking session, optionally with a reason; saving lifts the block. */
export function ClockUnblockForm({
  block,
  close,
  onPending,
}: {
  block: ClockBlock
  close: () => void
  onPending: (pending: boolean) => void
}) {
  const call = useServerFn(unblockAttendanceClock)
  const client = useQueryClient()
  const mutation = useMutation({
    mutationFn: (data: z.infer<typeof attendanceClockUnblockSchema>) =>
      call({ data }),
    retry: false,
  })
  const { session } = block
  const automaticEnd = formatAttendanceLocalInput(
    session.endedAt,
    session.timezone,
  )
  const defaultValues: z.input<typeof attendanceClockUnblockSchema> = {
    blockId: block.id,
    sessionId: session.id,
    revision: session.revision,
    end: automaticEnd,
    includeArrival: false,
    arrivedAt: '',
    reason: '',
  }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: attendanceClockUnblockSchema },
    onSubmit: async ({ value }) => {
      onPending(true)
      const result = await mutation
        .mutateAsync(attendanceClockUnblockSchema.parse(value))
        .catch(() => null)
      onPending(false)
      if (!result?.ok) {
        toast.error(
          result?.message ?? 'შესვლა ვერ განიბლოკა. განაახლეთ მონაცემები.',
        )
        return
      }
      toast.success(
        result.value.arrivalSessionId
          ? 'შესვლა განბლოკილია და დღევანდელი მოსვლა აღირიცხა.'
          : 'შესვლა განბლოკილია. თანამშრომელს შეუძლია მუშაობის დაწყება.',
      )
      close()
      await Promise.all([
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
      className="flex flex-col gap-section-gap"
    >
      <dl className="grid grid-cols-2 gap-3 rounded-xl border border-border/60 bg-muted/30 p-4 text-sm">
        <div className="flex flex-col gap-1">
          <dt className="text-caption">შესვლა</dt>
          <dd className="font-medium tabular-nums">
            {formatAttendanceDateTime(session.startedAt, session.timezone)}
          </dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-caption">ავტომატური გასვლა</dt>
          <dd className="font-medium tabular-nums">
            {formatAttendanceDateTime(session.endedAt, session.timezone)}
          </dd>
        </div>
      </dl>
      <Alert variant="warning">
        <IconClockOff aria-hidden="true" />
        <AlertDescription>
          შენახვამდე ეს სესია 0 საათად ითვლება დასწრებაში, აღრიცხვაში და
          ხელფასში. ავტომატური დროის დატოვება ჩაწერილ საათებს დაადასტურებს, უფრო
          ადრეული გასვლა კი რეალურ საათებს ჩაითვლის.
        </AlertDescription>
      </Alert>
      <FieldGroup className="gap-group-gap">
        <form.Field name="end">
          {(field) => (
            <div className="flex flex-col gap-2">
              <AttendanceDateTimeField
                id={`unblock-end-${block.id}`}
                label="ფაქტობრივი გასვლა"
                dateLabel="ფაქტობრივი გასვლის თარიღი"
                workDate={session.workDate}
                fixedDate={false}
                disabled={mutation.isPending}
                value={field.state.value}
                onChange={field.handleChange}
                onBlur={field.handleBlur}
                invalid={!field.state.meta.isValid}
                errors={field.state.meta.errors}
              />
              <FieldDescription>
                თანამშრომელთან ერთად დააზუსტეთ, როდის დაასრულა მუშაობა. თუ
                ავტომატური დრო სწორია, დატოვეთ უცვლელად.
              </FieldDescription>
            </div>
          )}
        </form.Field>
        <form.Field name="includeArrival">
          {(field) => (
            <Field orientation="horizontal">
              <div className="min-w-0 flex-1">
                <FieldLabel htmlFor={`unblock-arrival-switch-${block.id}`}>
                  დღევანდელი მოსვლის აღრიცხვა
                </FieldLabel>
                <FieldDescription>
                  თუ თანამშრომელი უკვე სამსახურშია, მიუთითეთ როდის მოვიდა.
                  ჩანაწერი ამ დროიდან მიმდინარე იქნება.
                </FieldDescription>
              </div>
              <Switch
                id={`unblock-arrival-switch-${block.id}`}
                checked={field.state.value}
                disabled={mutation.isPending}
                onCheckedChange={(checked) => {
                  field.handleChange(checked)
                  if (checked && !form.state.values.arrivedAt)
                    form.setFieldValue('arrivedAt', form.state.values.end)
                }}
              />
            </Field>
          )}
        </form.Field>
        <form.Subscribe
          selector={(state) => ({
            includeArrival: state.values.includeArrival,
            end: state.values.end,
          })}
        >
          {({ includeArrival, end }) =>
            includeArrival ? (
              <form.Field name="arrivedAt">
                {(field) => (
                  <AttendanceDateTimeField
                    id={`unblock-arrival-${block.id}`}
                    label="მოსვლის დრო"
                    dateLabel="მოსვლის თარიღი"
                    workDate={end.slice(0, 10) || session.workDate}
                    fixedDate={false}
                    disabled={mutation.isPending}
                    value={field.state.value}
                    onChange={field.handleChange}
                    onBlur={field.handleBlur}
                    invalid={!field.state.meta.isValid}
                    errors={field.state.meta.errors}
                  />
                )}
              </form.Field>
            ) : null
          }
        </form.Subscribe>
        <form.Field name="reason">
          {(field) => (
            <Field data-invalid={!field.state.meta.isValid}>
              <FieldLabel htmlFor={`unblock-reason-${block.id}`}>
                განბლოკვის მიზეზი{' '}
                <span className="font-normal text-muted-foreground">
                  (არასავალდებულო)
                </span>
              </FieldLabel>
              <Textarea
                id={`unblock-reason-${block.id}`}
                placeholder="მაგალითად: თანამშრომელმა 23:30-ზე დაასრულა, გასვლა დაავიწყდა"
                disabled={mutation.isPending}
                aria-describedby={`unblock-reason-${block.id}-description unblock-reason-${block.id}-error`}
                value={field.state.value}
                onChange={(event) => field.handleChange(event.target.value)}
                onBlur={field.handleBlur}
                aria-invalid={!field.state.meta.isValid}
              />
              <FieldDescription id={`unblock-reason-${block.id}-description`}>
                ცარიელის დატოვებისას ისტორიაში ავტომატური შენიშვნა ჩაიწერება.
              </FieldDescription>
              <FieldError
                id={`unblock-reason-${block.id}-error`}
                errors={field.state.meta.errors}
              />
            </Field>
          )}
        </form.Field>
      </FieldGroup>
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
              განბლოკვა
            </Button>
          </div>
        )}
      </form.Subscribe>
    </form>
  )
}
