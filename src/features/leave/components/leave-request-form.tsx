import { useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { useServerFn } from '@tanstack/react-start'
import { useQueryClient } from '@tanstack/react-query'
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
import { TimeInput } from '#/components/common/time-input'
import { createLeaveFormSchema, leaveKindSchema } from '../leave.schemas'
import type { CreateLeaveInput } from '../leave.schemas'
import { submitLeave } from '../leave.functions'
import { leaveKey } from '../leave.queries'
import {
  kindLabels,
  lastLeaveDayNote,
  leaveKindGroups,
} from '../leave.presentation'
import { isSingleDayLeave } from '../leave.rules'
import { LeaveDateInput } from './leave-date-input'
import { LeaveSelect } from './leave-select'

const kindOptions = leaveKindGroups.map(({ label, kinds }) => ({
  label,
  items: kinds.map((value) => ({ value, label: kindLabels[value] })),
}))

export function LeaveRequestForm({ onSaved }: { onSaved: () => void }) {
  const save = useServerFn(submitLeave)
  const client = useQueryClient()
  const [error, setError] = useState('')
  const defaultValues: CreateLeaveInput = {
    kind: 'day_off',
    startDate: '',
    endDate: '',
    leaveTime: null,
    note: '',
  }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: createLeaveFormSchema },
    onSubmit: async ({ value }) => {
      setError('')
      try {
        const result = await save({ data: createLeaveFormSchema.parse(value) })
        if (!result.ok) {
          setError(result.message)
          toast.error(result.message)
          return
        }
      } catch {
        const message =
          'მოთხოვნა ვერ გაიგზავნა. გადაამოწმეთ სია ხელახლა გაგზავნამდე.'
        setError(message)
        toast.error(message)
        return
      }
      toast.success('მოთხოვნა გაგზავნილია.')
      void client.invalidateQueries({ queryKey: leaveKey })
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
          <FieldGroup>
            <form.Field name="kind">
              {(field) => (
                <Field data-invalid={!field.state.meta.isValid}>
                  <FieldLabel htmlFor="leave-kind">
                    მოთხოვნის ტიპი <span aria-hidden="true">*</span>
                  </FieldLabel>
                  <LeaveSelect
                    id="leave-kind"
                    required
                    value={field.state.value}
                    groups={kindOptions}
                    disabled={pending}
                    invalid={!field.state.meta.isValid}
                    onBlur={field.handleBlur}
                    onChange={(value) => {
                      const parsed = leaveKindSchema.safeParse(value)
                      if (parsed.success) {
                        field.handleChange(parsed.data)
                        if (parsed.data !== 'early_leave')
                          form.setFieldValue('leaveTime', null)
                        if (parsed.data === 'sick_leave')
                          form.setFieldValue('endDate', null)
                        else if (isSingleDayLeave(parsed.data))
                          form.setFieldValue(
                            'endDate',
                            form.getFieldValue('startDate'),
                          )
                        else if (form.getFieldValue('endDate') === null)
                          form.setFieldValue('endDate', '')
                      }
                    }}
                  />
                  <FieldError
                    id="leave-kind-error"
                    errors={field.state.meta.errors}
                  />
                </Field>
              )}
            </form.Field>
            <form.Subscribe selector={(state) => state.values.kind}>
              {(kind) => (
                <div
                  className={
                    kind === 'early_leave' ||
                    (!isSingleDayLeave(kind) && kind !== 'sick_leave')
                      ? 'grid gap-4 sm:grid-cols-2'
                      : 'grid gap-4'
                  }
                >
                  {(isSingleDayLeave(kind) || kind === 'sick_leave'
                    ? (['startDate'] as const)
                    : (['startDate', 'endDate'] as const)
                  ).map((name) => (
                    <form.Field key={name} name={name}>
                      {(field) => (
                        <Field data-invalid={!field.state.meta.isValid}>
                          <FieldLabel htmlFor={`leave-${name}`}>
                            {isSingleDayLeave(kind)
                              ? 'თარიღი'
                              : name === 'startDate'
                                ? 'დაწყება'
                                : 'დასრულება'}{' '}
                            <span aria-hidden="true">*</span>
                          </FieldLabel>
                          <LeaveDateInput
                            id={`leave-${name}`}
                            value={field.state.value ?? ''}
                            disabled={pending}
                            invalid={!field.state.meta.isValid}
                            onChange={(value) => {
                              field.handleChange(value)
                              if (isSingleDayLeave(kind))
                                form.setFieldValue('endDate', value)
                            }}
                            onBlur={field.handleBlur}
                          />
                          <FieldError
                            id={`leave-${name}-error`}
                            errors={field.state.meta.errors}
                          />
                        </Field>
                      )}
                    </form.Field>
                  ))}
                  {kind === 'early_leave' ? (
                    <form.Field name="leaveTime">
                      {(field) => (
                        <Field data-invalid={!field.state.meta.isValid}>
                          <FieldLabel htmlFor="leave-time">
                            წასვლის დრო <span aria-hidden="true">*</span>
                          </FieldLabel>
                          <TimeInput
                            id="leave-time"
                            className="h-control-md w-28 tabular-nums"
                            required
                            disabled={pending}
                            aria-describedby="leave-time-error"
                            aria-invalid={!field.state.meta.isValid}
                            value={field.state.value ?? ''}
                            onChange={field.handleChange}
                            onBlur={field.handleBlur}
                          />
                          <FieldError
                            id="leave-time-error"
                            errors={field.state.meta.errors}
                          />
                        </Field>
                      )}
                    </form.Field>
                  ) : null}
                </div>
              )}
            </form.Subscribe>
            <form.Subscribe
              selector={(state) =>
                [state.values.kind, state.values.endDate] as const
              }
            >
              {([kind, endDate]) =>
                kind === 'sick_leave' ? (
                  <Alert variant="info" role="status">
                    <AlertDescription>
                      დროებითი შრომისუუნარობა. დასრულების თარიღს მოგვიანებით
                      დააფიქსირებთ. დიაგნოზის მითითება საჭირო არ არის.
                    </AlertDescription>
                  </Alert>
                ) : kind === 'vacation' ? (
                  <Alert variant="info" role="status">
                    <AlertDescription>
                      {lastLeaveDayNote(kind, endDate)}
                    </AlertDescription>
                  </Alert>
                ) : kind === 'unpaid_leave' ? (
                  <Alert variant="info" role="status">
                    <AlertDescription>
                      {lastLeaveDayNote(kind, endDate)}
                    </AlertDescription>
                    <AlertDescription>
                      ამ დღეებში ხელფასი არ ანაზღაურდება. ფიქსირებული ხელფასი
                      დამტკიცებული სამუშაო დღეების შესაბამისად შემცირდება.
                    </AlertDescription>
                  </Alert>
                ) : kind === 'unpaid_day_off' ? (
                  <Alert variant="info" role="status">
                    <AlertDescription>
                      ეს დღე არ ანაზღაურდება და Day off-ის ლიმიტს არ ამცირებს.
                    </AlertDescription>
                    <AlertDescription>
                      დამტკიცების შემდეგ ფიქსირებული ხელფასი ერთი სამუშაო დღის
                      თანხით შემცირდება. საათობრივი ხელფასი მხოლოდ ნამუშევარ
                      დროს ითვლის.
                    </AlertDescription>
                  </Alert>
                ) : kind === 'early_leave' ? (
                  <Alert variant="info" role="status">
                    <AlertDescription>
                      დამტკიცების შემდეგ ამ დღეს განრიგი მითითებულ დროს
                      მთავრდება. წასვლისას აუცილებლად დააფიქსირეთ გასვლა.
                    </AlertDescription>
                  </Alert>
                ) : null
              }
            </form.Subscribe>
            <form.Field name="note">
              {(field) => (
                <Field data-invalid={!field.state.meta.isValid}>
                  <FieldLabel htmlFor="leave-note">კომენტარი</FieldLabel>
                  <Textarea
                    id="leave-note"
                    value={field.state.value}
                    disabled={pending}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={!field.state.meta.isValid}
                    aria-describedby="leave-note-error"
                  />
                  <FieldError
                    id="leave-note-error"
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
                    გადაამოწმეთ მოთხოვნის ველები.
                  </p>
                ) : null
              }
            </form.Subscribe>
            <Button
              type="submit"
              depth="raised"
              disabled={pending}
              aria-busy={pending}
            >
              {pending ? (
                <Spinner data-icon="inline-start" aria-hidden="true" />
              ) : null}
              მოთხოვნის გაგზავნა
            </Button>
          </FieldGroup>
        )}
      </form.Subscribe>
    </form>
  )
}
