import type { z } from 'zod'
import { useForm } from '@tanstack/react-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useServerFn } from '@tanstack/react-start'
import { IconCheck, IconInfoCircle } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import { Checkbox } from '#/components/ui/checkbox'
import { Textarea } from '#/components/ui/textarea'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { Spinner } from '#/components/ui/spinner'
import { RadioGroup, RadioGroupItem } from '#/components/ui/radio-group'
import { decideAttendance } from '../attendance.functions'
import { attendanceReviewSchema } from '../attendance.schemas'
import type { ReviewSession } from '../attendance.types'

export function AttendanceReviewForm({
  session,
  close,
  onPending,
}: {
  session: ReviewSession
  close: () => void
  onPending: (pending: boolean) => void
}) {
  const call = useServerFn(decideAttendance)
  const client = useQueryClient()
  const mutation = useMutation({
    mutationFn: (data: z.infer<typeof attendanceReviewSchema>) =>
      call({ data }),
    retry: false,
  })
  const form = useForm({
    defaultValues: {
      sessionId: session.id,
      revision: session.revision,
      reason: '',
      decision: 'approve' as 'approve' | 'reject',
      approveOutside: false,
    },
    validators: { onSubmit: attendanceReviewSchema },
    onSubmit: async ({ value }) => {
      onPending(true)
      const result = await mutation.mutateAsync(value).catch(() => null)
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
      await Promise.all([
        client.invalidateQueries({ queryKey: ['team-attendance'] }),
        client.invalidateQueries({ queryKey: ['company-attendance-user'] }),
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
      <FieldGroup className="gap-group-gap">
        <Alert variant="info">
          <IconInfoCircle aria-hidden="true" />
          <AlertDescription className="text-xs leading-5">
            დასწრების დადასტურება ადასტურებს დროის სისწორეს. განრიგს გარეთ
            აღრიცხული დროის ზეგანაკვეთურად დამტკიცება ცალკე არჩევანია. შესვენება
            ავტომატურად არ აკლდება.
          </AlertDescription>
        </Alert>
        <form.Field name="decision">
          {(field) => (
            <Field>
              <FieldLabel>გადაწყვეტილება</FieldLabel>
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
        <form.Field name="approveOutside">
          {(field) => (
            <Field>
              <div className="flex items-start gap-2.5 rounded-xl border bg-muted/20 p-3">
                <Checkbox
                  id={`outside-${session.id}`}
                  className="mt-0.5"
                  checked={field.state.value}
                  onCheckedChange={(value) =>
                    field.handleChange(value === true)
                  }
                />
                <FieldLabel
                  htmlFor={`outside-${session.id}`}
                  className="cursor-pointer leading-snug"
                >
                  განრიგს გარეთ აღრიცხული დროის ზეგანაკვეთურად დამტკიცება
                </FieldLabel>
              </div>
              <FieldError errors={field.state.meta.errors} />
            </Field>
          )}
        </form.Field>
        <form.Field name="reason">
          {(field) => (
            <Field data-invalid={!field.state.meta.isValid}>
              <FieldLabel htmlFor={`review-reason-${session.id}`}>
                გადაწყვეტილების მიზეზი
              </FieldLabel>
              <Textarea
                id={`review-reason-${session.id}`}
                placeholder="მიუთითეთ გადაწყვეტილების მიზეზი"
                value={field.state.value}
                onChange={(event) => field.handleChange(event.target.value)}
                onBlur={field.handleBlur}
                aria-invalid={!field.state.meta.isValid}
              />
              <FieldError errors={field.state.meta.errors} />
            </Field>
          )}
        </form.Field>
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(pending) => (
            <div className="flex justify-end">
              <Button
                type="submit"
                depth="raised"
                className="w-full sm:w-auto"
                disabled={
                  pending ||
                  !session.endedAt ||
                  session.reviewState !== 'pending'
                }
                aria-busy={pending}
              >
                {pending ? (
                  <Spinner data-icon="inline-start" aria-hidden="true" />
                ) : (
                  <IconCheck data-icon="inline-start" aria-hidden="true" />
                )}
                გადაწყვეტილების შენახვა
              </Button>
            </div>
          )}
        </form.Subscribe>
      </FieldGroup>
    </form>
  )
}
