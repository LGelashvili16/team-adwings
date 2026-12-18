import type { z } from 'zod'
import { useForm } from '@tanstack/react-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useServerFn } from '@tanstack/react-start'
import { IconCheck } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { Checkbox } from '#/components/ui/checkbox'
import { Textarea } from '#/components/ui/textarea'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { Spinner } from '#/components/ui/spinner'
import { RadioGroup, RadioGroupItem } from '#/components/ui/radio-group'
import { decideAttendance } from '../attendance.functions'
import { attendanceReviewSchema } from '../attendance.schemas'
import { formatAttendanceDuration, sessionMetrics } from '../attendance.rules'
import type { ReviewSession } from '../attendance.types'

/**
 * Approve or reject a finished session from the attendance record sheet. Approval confirms the
 * recorded times; rejection keeps the session out of payroll. Time outside the schedule becomes
 * overtime only when the reviewer also approves it here.
 */
export function AttendanceReviewForm({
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
  const call = useServerFn(decideAttendance)
  const client = useQueryClient()
  const mutation = useMutation({
    mutationFn: (data: z.infer<typeof attendanceReviewSchema>) =>
      call({ data }),
    retry: false,
  })
  const defaultValues: z.input<typeof attendanceReviewSchema> = {
    sessionId: session.id,
    revision: session.revision,
    reason: '',
    decision: 'approve',
    approveOutside: false,
  }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: attendanceReviewSchema },
    onSubmit: async ({ value }) => {
      onPending(true)
      const result = await mutation
        .mutateAsync(attendanceReviewSchema.parse(value))
        .catch(() => null)
      onPending(false)
      if (!result?.ok) {
        toast.error(
          result?.message ??
            'გადაწყვეტილება ვერ შეინახა. განაახლეთ მონაცემები.',
        )
        return
      }
      toast.success('დასწრების განხილვა შენახულია.')
      close()
      onSaved?.()
      await Promise.all([
        client.invalidateQueries({ queryKey: ['team-attendance'] }),
        client.invalidateQueries({ queryKey: ['company-attendance-user'] }),
        client.invalidateQueries({
          queryKey: ['company-attendance-attention'],
        }),
        client.invalidateQueries({ queryKey: ['company-timesheets'] }),
      ])
    },
  })
  const decided = session.reviewState !== 'pending'
  const outsideSeconds = session.endedAt
    ? sessionMetrics(
        session.startedAt,
        session.endedAt,
        session.expectedStartAt,
        session.expectedEndAt,
        session.endedAt,
        session,
      ).outsideSeconds
    : 0
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <Card className="gap-0 overflow-hidden rounded-2xl py-0 shadow-card">
        <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border/60 bg-muted/20 px-4 py-3 md:px-5">
          <CardTitle className="text-card-title">გადაწყვეტილება</CardTitle>
          {decided ? (
            <Badge
              variant={session.reviewState === 'approved' ? 'green' : 'red'}
            >
              {session.reviewState === 'approved'
                ? 'დადასტურებული'
                : 'უარყოფილი'}
            </Badge>
          ) : null}
        </CardHeader>
        {!session.endedAt || decided ? (
          <CardContent className="text-caption p-4 md:p-5">
            {!session.endedAt
              ? 'გადაწყვეტილება შესაძლებელია სესიის დასრულების შემდეგ.'
              : 'დროის შესწორება ჩანაწერს ხელახლა განსახილველს ხდის.'}
          </CardContent>
        ) : (
          <>
            <CardContent className="p-4 md:p-5">
              <FieldGroup className="gap-group-gap">
                <form.Field name="decision">
                  {(field) => (
                    <Field>
                      <FieldLabel className="sr-only">
                        გადაწყვეტილება
                      </FieldLabel>
                      <RadioGroup
                        aria-label="გადაწყვეტილება"
                        value={field.state.value}
                        className="grid grid-cols-2 gap-control-gap"
                        onValueChange={(value) => {
                          if (value === 'approve' || value === 'reject')
                            field.handleChange(value)
                        }}
                      >
                        <div className="relative flex items-center gap-2.5 rounded-xl border bg-muted/20 px-3 py-2.5 transition-colors has-data-checked:border-primary/40 has-data-checked:bg-primary/10">
                          <RadioGroupItem
                            id={`approve-${session.id}`}
                            value="approve"
                            className="z-10"
                          />
                          <FieldLabel
                            htmlFor={`approve-${session.id}`}
                            className="cursor-pointer after:absolute after:inset-0"
                          >
                            დადასტურება
                          </FieldLabel>
                        </div>
                        <div className="relative flex items-center gap-2.5 rounded-xl border bg-muted/20 px-3 py-2.5 transition-colors has-data-checked:border-destructive/40 has-data-checked:bg-destructive/10">
                          <RadioGroupItem
                            id={`reject-${session.id}`}
                            value="reject"
                            className="z-10"
                          />
                          <FieldLabel
                            htmlFor={`reject-${session.id}`}
                            className="cursor-pointer after:absolute after:inset-0"
                          >
                            უარყოფა
                          </FieldLabel>
                        </div>
                      </RadioGroup>
                      <FieldError errors={field.state.meta.errors} />
                    </Field>
                  )}
                </form.Field>
                <form.Subscribe selector={(state) => state.values.decision}>
                  {(decision) =>
                    decision === 'approve' && outsideSeconds > 0 ? (
                      <form.Field name="approveOutside">
                        {(field) => (
                          <Field orientation="horizontal">
                            <Checkbox
                              id={`outside-${session.id}`}
                              checked={field.state.value}
                              onCheckedChange={(value) =>
                                field.handleChange(value === true)
                              }
                            />
                            <div className="flex flex-col gap-0.5">
                              <FieldLabel
                                htmlFor={`outside-${session.id}`}
                                className="cursor-pointer"
                              >
                                ზეგანაკვეთურის დამტკიცება
                              </FieldLabel>
                              <FieldDescription className="tabular-nums">
                                განრიგს გარეთ აღრიცხულია{' '}
                                {formatAttendanceDuration(outsideSeconds)}
                              </FieldDescription>
                            </div>
                          </Field>
                        )}
                      </form.Field>
                    ) : null
                  }
                </form.Subscribe>
                <form.Field name="reason">
                  {(field) => (
                    <Field data-invalid={!field.state.meta.isValid}>
                      <FieldLabel htmlFor={`review-reason-${session.id}`}>
                        შენიშვნა
                      </FieldLabel>
                      <Textarea
                        id={`review-reason-${session.id}`}
                        placeholder="მიუთითეთ შენიშვნა"
                        value={field.state.value ?? ''}
                        onChange={(event) =>
                          field.handleChange(event.target.value)
                        }
                        onBlur={field.handleBlur}
                        aria-invalid={!field.state.meta.isValid}
                      />
                      <FieldError errors={field.state.meta.errors} />
                    </Field>
                  )}
                </form.Field>
              </FieldGroup>
            </CardContent>
            <CardFooter className="justify-end border-t border-border/60 bg-muted/15 px-4 py-3.5 md:px-5">
              <form.Subscribe selector={(state) => state.isSubmitting}>
                {(pending) => (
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
                    გადაწყვეტილების შენახვა
                  </Button>
                )}
              </form.Subscribe>
            </CardFooter>
          </>
        )}
      </Card>
    </form>
  )
}
