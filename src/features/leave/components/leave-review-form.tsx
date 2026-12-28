import { useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { useServerFn } from '@tanstack/react-start'
import { useQueryClient } from '@tanstack/react-query'
import { IconCheck } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import { Textarea } from '#/components/ui/textarea'
import { Spinner } from '#/components/ui/spinner'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { reviewLeaveSchema, reviewLeaveFormSchema } from '../leave.schemas'
import type { ReviewLeaveInput } from '../leave.schemas'
import type { LeaveItem } from '../leave.types'
import { decideLeave } from '../leave.functions'
import { leaveKey } from '../leave.queries'
import { dayOffAllowanceKey } from '../day-off-allowance.queries'
import { kindLabels, lastLeaveDayNote } from '../leave.presentation'
import { TimeInput } from '#/components/common/time-input'
import { LeaveDateInput } from './leave-date-input'
import { LeaveSelect } from './leave-select'

const actions = [
  { value: 'approved', label: 'დამტკიცება' },
  { value: 'rejected', label: 'უარყოფა' },
  { value: 'modified', label: 'მხოლოდ თარიღების შეცვლა' },
]
export function LeaveReviewForm({
  item,
  onSaved,
}: {
  item: LeaveItem
  onSaved: () => void
}) {
  const save = useServerFn(decideLeave)
  const client = useQueryClient()
  const [error, setError] = useState('')
  // Day off and early leave cover exactly one date.
  const singleDay = item.kind === 'day_off' || item.kind === 'early_leave'
  const defaultValues: ReviewLeaveInput = {
    id: item.id,
    revision: item.revision,
    startDate: item.startDate,
    endDate: singleDay ? item.startDate : item.endDate,
    leaveTime: item.leaveTime,
    reason: '',
    action: 'approved',
  }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: reviewLeaveFormSchema },
    onSubmit: async ({ value }) => {
      setError('')
      try {
        const result = await save({ data: value })
        if (!result.ok) {
          setError(result.message)
          toast.error(result.message)
          void client.invalidateQueries({ queryKey: leaveKey })
          return
        }
      } catch {
        const message =
          'განხილვა ვერ დასრულდა. განაახლეთ სია და სცადეთ ხელახლა.'
        setError(message)
        toast.error(message)
        return
      }
      toast.success(
        value.action === 'modified'
          ? 'თარიღები შეცვლილია. მოთხოვნა კვლავ მოლოდინშია.'
          : value.action === 'approved'
            ? 'მოთხოვნა დამტკიცებულია.'
            : 'მოთხოვნა უარყოფილია.',
      )
      void client.invalidateQueries({ queryKey: leaveKey })
      void client.invalidateQueries({ queryKey: dayOffAllowanceKey })
      onSaved()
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
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(pending) => (
          <FieldGroup className="gap-4">
            <div className="flex flex-col gap-1 rounded-xl border border-border/60 bg-muted/25 px-3.5 py-2.5">
              <p className="break-words text-sm font-medium text-foreground">
                {item.name} · {kindLabels[item.kind]}
              </p>
              {item.note ? (
                <p className="whitespace-pre-wrap break-words text-caption">
                  {item.note}
                </p>
              ) : null}
            </div>
            <div
              className={
                item.kind === 'day_off'
                  ? 'grid gap-4'
                  : 'grid gap-4 sm:grid-cols-2'
              }
            >
              {(singleDay ||
              (item.kind === 'sick_leave' && item.endDate === null)
                ? (['startDate'] as const)
                : (['startDate', 'endDate'] as const)
              ).map((name) => (
                <form.Field key={name} name={name}>
                  {(field) => (
                    <Field data-invalid={!field.state.meta.isValid}>
                      <FieldLabel htmlFor={`review-${name}`}>
                        {singleDay
                          ? 'თარიღი'
                          : name === 'startDate'
                            ? 'დაწყება'
                            : 'დასრულება'}{' '}
                        <span aria-hidden="true">*</span>
                      </FieldLabel>
                      <LeaveDateInput
                        id={`review-${name}`}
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
                        id={`review-${name}-error`}
                        errors={field.state.meta.errors}
                      />
                    </Field>
                  )}
                </form.Field>
              ))}
              {item.kind === 'early_leave' ? (
                <form.Field name="leaveTime">
                  {(field) => (
                    <Field data-invalid={!field.state.meta.isValid}>
                      <FieldLabel htmlFor="review-leave-time">
                        წასვლის დრო <span aria-hidden="true">*</span>
                      </FieldLabel>
                      <TimeInput
                        id="review-leave-time"
                        className="h-control-md w-28 tabular-nums"
                        required
                        disabled={pending}
                        aria-describedby="review-leave-time-error"
                        aria-invalid={!field.state.meta.isValid}
                        value={field.state.value ?? ''}
                        onChange={field.handleChange}
                        onBlur={field.handleBlur}
                      />
                      <FieldError
                        id="review-leave-time-error"
                        errors={field.state.meta.errors}
                      />
                    </Field>
                  )}
                </form.Field>
              ) : null}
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
                  </Alert>
                ) : null
              }
            </form.Subscribe>
            <form.Field name="action">
              {(field) => (
                <Field data-invalid={!field.state.meta.isValid}>
                  <FieldLabel htmlFor="review-action">
                    მოქმედება <span aria-hidden="true">*</span>
                  </FieldLabel>
                  <LeaveSelect
                    id="review-action"
                    required
                    value={field.state.value}
                    items={actions}
                    disabled={pending}
                    invalid={!field.state.meta.isValid}
                    onBlur={field.handleBlur}
                    onChange={(value) => {
                      const parsed =
                        reviewLeaveSchema.shape.action.safeParse(value)
                      if (parsed.success) field.handleChange(parsed.data)
                    }}
                  />
                  <FieldError
                    id="review-action-error"
                    errors={field.state.meta.errors}
                  />
                </Field>
              )}
            </form.Field>
            <form.Field name="reason">
              {(field) => (
                <Field data-invalid={!field.state.meta.isValid}>
                  <FieldLabel htmlFor="review-reason">აღწერა</FieldLabel>
                  <Textarea
                    id="review-reason"
                    value={field.state.value}
                    disabled={pending}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={!field.state.meta.isValid}
                    aria-describedby="review-reason-error"
                  />
                  <FieldError
                    id="review-reason-error"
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
            <form.Subscribe selector={(state) => state.errors}>
              {(errors) =>
                errors.length ? (
                  <p role="alert" className="text-sm text-destructive">
                    გადაამოწმეთ განხილვის ველები.
                  </p>
                ) : null
              }
            </form.Subscribe>
            <Button
              type="submit"
              depth="raised"
              className="w-full sm:w-auto sm:self-end"
              disabled={pending}
              aria-busy={pending}
            >
              {pending ? (
                <Spinner data-icon="inline-start" aria-hidden="true" />
              ) : (
                <IconCheck data-icon="inline-start" aria-hidden="true" />
              )}
              განხილვის შენახვა
            </Button>
          </FieldGroup>
        )}
      </form.Subscribe>
    </form>
  )
}
