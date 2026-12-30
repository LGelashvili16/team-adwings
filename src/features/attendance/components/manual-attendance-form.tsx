import { useState } from 'react'
import { useForm, useStore } from '@tanstack/react-form'
import { useQueryClient } from '@tanstack/react-query'
import { useServerFn } from '@tanstack/react-start'
import type { z } from 'zod'
import {
  IconDeviceFloppy,
  IconLogin2,
  IconLogout2,
  IconMoonStars,
} from '@tabler/icons-react'
import { toast } from 'sonner'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { Card, CardContent, CardHeader } from '#/components/ui/card'
import {
  Field,
  FieldLabel,
  FieldError,
  FieldGroup,
  FieldDescription,
} from '#/components/ui/field'
import { Button } from '#/components/ui/button'
import { Switch } from '#/components/ui/switch'
import { Textarea } from '#/components/ui/textarea'
import { Spinner } from '#/components/ui/spinner'
import { AttendanceDateTimeField } from './attendance-date-time-field'
import { ManualAttendanceApproval } from './manual-attendance-approval'
import { manualAttendanceSchema } from '../attendance.schemas'
import { recordManualAttendance } from '../attendance.functions'
import {
  formatAttendanceLocalInput,
  formatAttendanceTime,
} from '../attendance.rules'
import type { RestPeriod } from '../attendance.types'

export function ManualAttendanceForm({
  userId,
  employeeName,
  timezone,
  serverNow,
  restPeriod,
  canApprove,
  onPending,
  close,
}: {
  userId: string
  employeeName: string
  timezone: string
  serverNow: string
  /** The employee's rest period window today; an open record cannot start inside it. */
  restPeriod: RestPeriod | null
  /** The actor may review this employee (their own only with the self-review grant), so may approve on save. */
  canApprove: boolean
  onPending: (busy: boolean) => void
  close: () => void
}) {
  const call = useServerFn(recordManualAttendance)
  const client = useQueryClient()
  const [requestId] = useState(() => crypto.randomUUID())
  const [error, setError] = useState('')
  const initial = formatAttendanceLocalInput(serverNow, timezone)
  const defaultValues: z.input<typeof manualAttendanceSchema> = {
    userId,
    requestId,
    start: initial,
    includeEnd: false,
    end: '',
    reason: '',
    approve: false,
    approveOutside: false,
  }
  const form = useForm({
    defaultValues,
    validators: {
      onChange: manualAttendanceSchema,
      onSubmit: manualAttendanceSchema,
    },
    onSubmit: async ({ value }) => {
      onPending(true)
      try {
        const result = await call({ data: manualAttendanceSchema.parse(value) })
        if (!result.ok) {
          setError(result.message)
          toast.error(result.message)
          return
        }
        toast.success(
          value.approve
            ? 'დასწრების ჩანაწერი შენახულია და დადასტურდა.'
            : 'დასწრების ჩანაწერი შენახულია.',
        )
        await Promise.all(
          [
            'team-attendance',
            'company-attendance-user',
            'company-attendance-users',
            'company-attendance-attention',
            'company-timesheets',
            'attendance',
          ].map((key) => client.invalidateQueries({ queryKey: [key] })),
        )
        close()
      } catch {
        const message =
          'დასწრება ვერ შეინახა. გადაამოწმეთ დრო და სცადეთ ხელახლა.'
        setError(message)
        toast.error(message)
      } finally {
        onPending(false)
      }
    },
  })
  const pending = useStore(form.store, (state) => state.isSubmitting)
  // HR may record work inside the rest period (decided on 2026-12-18): the employee may really
  // have worked then. The note only tells HR that the employee could not have clocked in
  // themselves. Local inputs share one format, so string order is time order.
  const restLocal = restPeriod
    ? {
        from: formatAttendanceLocalInput(restPeriod.startsAt, timezone),
        until: formatAttendanceLocalInput(restPeriod.endsAt, timezone),
      }
    : null
  const startsInRest = useStore(
    form.store,
    (state) =>
      restLocal !== null &&
      restLocal.from <= state.values.start &&
      state.values.start < restLocal.until,
  )
  return (
    <form
      noValidate
      className="flex flex-col gap-group-gap"
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <Card className="gap-0 overflow-hidden rounded-2xl py-0 shadow-card">
        <CardHeader className="border-b border-border/60 bg-muted/20 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
              <IconLogin2 className="size-icon-sm" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 className="text-card-title">შესვლა</h3>
              <p className="text-caption truncate">
                {employeeName} · დასწრების ახალი ჩანაწერი
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-4">
          <form.Field name="start">
            {(field) => (
              <AttendanceDateTimeField
                id="manual-start"
                label="შესვლის დრო"
                dateLabel="შესვლის თარიღი"
                value={field.state.value}
                workDate="2000-01-01"
                fixedDate={false}
                disabled={pending}
                invalid={!field.state.meta.isValid}
                errors={field.state.meta.errors}
                onChange={field.handleChange}
                onBlur={field.handleBlur}
              />
            )}
          </form.Field>
        </CardContent>
      </Card>

      <Card className="gap-0 overflow-hidden rounded-2xl py-0 shadow-card">
        <CardContent className="p-4">
          <form.Field name="includeEnd">
            {(field) => (
              <Field orientation="horizontal">
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-amber-500/12 text-amber-600 dark:text-amber-400">
                    <IconLogout2 className="size-icon-sm" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <FieldLabel htmlFor="manual-include-end">
                      გასვლის დამატება
                    </FieldLabel>
                    <FieldDescription className="text-caption">
                      გამორთვისას ჩანაწერი მიმდინარე დარჩება.
                    </FieldDescription>
                  </div>
                </div>
                <Switch
                  id="manual-include-end"
                  checked={field.state.value}
                  onCheckedChange={(checked) => {
                    field.handleChange(checked)
                    if (checked && !form.state.values.end)
                      form.setFieldValue('end', initial)
                    // An open record cannot be approved, so its approval choice resets.
                    if (!checked) {
                      form.setFieldValue('approve', false)
                      form.setFieldValue('approveOutside', false)
                    }
                  }}
                  disabled={pending}
                />
              </Field>
            )}
          </form.Field>
          <form.Subscribe
            selector={(state) => ({
              includeEnd: state.values.includeEnd,
              start: state.values.start,
              busy: state.isSubmitting,
            })}
          >
            {({ includeEnd, start, busy }) =>
              includeEnd ? (
                <div className="mt-4 border-t border-border/60 pt-4">
                  <form.Field name="end">
                    {(field) => (
                      <AttendanceDateTimeField
                        id="manual-end"
                        label="გასვლის დრო"
                        dateLabel="გასვლის თარიღი"
                        value={field.state.value}
                        workDate={start.slice(0, 10)}
                        fixedDate={false}
                        disabled={busy}
                        invalid={!field.state.meta.isValid}
                        errors={field.state.meta.errors}
                        onChange={field.handleChange}
                        onBlur={field.handleBlur}
                      />
                    )}
                  </form.Field>
                </div>
              ) : null
            }
          </form.Subscribe>
        </CardContent>
      </Card>

      <Card className="gap-0 overflow-hidden rounded-2xl py-0 shadow-card">
        <CardContent className="p-4">
          <FieldGroup>
            <form.Field name="reason">
              {(field) => (
                <Field data-invalid={!field.state.meta.isValid}>
                  <FieldLabel htmlFor="manual-reason">შენიშვნა</FieldLabel>
                  <Textarea
                    id="manual-reason"
                    placeholder="დაამატეთ მოკლე შენიშვნა (არასავალდებულო)"
                    aria-describedby="manual-reason-error"
                    value={field.state.value ?? ''}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={!field.state.meta.isValid}
                    disabled={pending}
                  />
                  <FieldError
                    id="manual-reason-error"
                    errors={field.state.meta.errors}
                  />
                </Field>
              )}
            </form.Field>
          </FieldGroup>
        </CardContent>
      </Card>

      {canApprove ? (
        <form.Subscribe
          selector={(state) => ({
            includeEnd: state.values.includeEnd,
            approve: state.values.approve ?? false,
            approveOutside: state.values.approveOutside ?? false,
            busy: state.isSubmitting,
          })}
        >
          {({ includeEnd, approve, approveOutside, busy }) =>
            includeEnd ? (
              <ManualAttendanceApproval
                approve={approve}
                approveOutside={approveOutside}
                disabled={busy}
                onApproveChange={(checked) => {
                  form.setFieldValue('approve', checked)
                  if (!checked) form.setFieldValue('approveOutside', false)
                }}
                onApproveOutsideChange={(checked) =>
                  form.setFieldValue('approveOutside', checked)
                }
              />
            ) : null
          }
        </form.Subscribe>
      ) : null}

      {startsInRest && restPeriod ? (
        <Alert variant="info" role="status">
          <IconMoonStars aria-hidden="true" />
          <AlertTitle>შესვლის დრო დასვენების პერიოდშია</AlertTitle>
          <AlertDescription>
            {formatAttendanceTime(restPeriod.startsAt, timezone)}-დან{' '}
            {formatAttendanceTime(restPeriod.endsAt, timezone)}-მდე თანამშრომელი
            სამუშაოს თავად ვერ დაიწყებს. თუ ამ დროს რეალურად მუშაობდა, ჩანაწერი
            მაინც შეინახება.
          </AlertDescription>
        </Alert>
      ) : null}

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-col-reverse justify-end gap-control-gap border-t border-border/60 pt-4 sm:flex-row">
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(busy) => (
            <>
              <Button
                type="button"
                variant="outline"
                depth="raised"
                disabled={busy}
                onClick={close}
              >
                გაუქმება
              </Button>
              <Button
                type="submit"
                depth="raised"
                disabled={busy}
                aria-busy={busy}
              >
                {busy ? (
                  <Spinner data-icon="inline-start" aria-hidden="true" />
                ) : (
                  <IconDeviceFloppy
                    data-icon="inline-start"
                    aria-hidden="true"
                  />
                )}
                ჩანაწერის შენახვა
              </Button>
            </>
          )}
        </form.Subscribe>
      </div>
    </form>
  )
}
