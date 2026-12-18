import type { z } from 'zod'
import { useForm } from '@tanstack/react-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useServerFn } from '@tanstack/react-start'
import { toast } from 'sonner'
import { IconInfoCircle } from '@tabler/icons-react'
import { TimeInput } from '#/components/common/time-input'
import { Input } from '#/components/ui/input'
import { Alert, AlertDescription } from '#/components/ui/alert'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { Button } from '#/components/ui/button'
import { Spinner } from '#/components/ui/spinner'
import { updateAttendanceAutoCheckout } from '../attendance.functions'
import { attendanceAutoCheckoutSchema } from '../attendance.schemas'

type AutoCheckoutValues = z.infer<typeof attendanceAutoCheckoutSchema>

/** One field per automatic clock-out time and the rest period end; all apply to every salary kind. */
const checkoutFields = [
  {
    name: 'eveningCheckoutTime',
    id: 'attendance-evening-checkout',
    label: 'საღამოს გასვლა განრიგის გარეშე დღეს',
    description:
      'დასვენების დღეს ან განრიგის გარეშე დღეს სესია ამ დროს სრულდება.',
  },
  {
    name: 'morningCheckoutTime',
    id: 'attendance-morning-checkout',
    label: 'დილის ავტომატური გასვლა',
    description:
      'საღამოს გასვლის შემდეგ ან 00:00-დან 05:00-მდე დაწყებული სესია ამ დროს სრულდება. თუ სისტემამ დაასრულა, სამუშაოს დაწყება იბლოკება, სანამ HR არ გადაამოწმებს საათებს და არ განბლოკავს.',
  },
  {
    name: 'restPeriodEndTime',
    id: 'attendance-rest-period-end',
    label: 'დასვენების პერიოდის დასრულება',
    description:
      'საღამოს ავტომატური გასვლიდან ამ დრომდე სამუშაოს დაწყება ყველასთვის შეუძლებელია. მაგალითად, 18:00-მდე განრიგით, 15 წუთით და 20:00-ით სამუშაოს დაწყება 18:15-დან 20:00-მდე შეუძლებელია. ცვლილება მაშინვე მოქმედებს.',
  },
] as const

export function AttendanceAutoCheckoutForm({
  setting,
}: {
  setting: AutoCheckoutValues
}) {
  const call = useServerFn(updateAttendanceAutoCheckout)
  const client = useQueryClient()
  const mutation = useMutation({
    mutationFn: (data: AutoCheckoutValues) => call({ data }),
    retry: false,
  })
  const form = useForm({
    defaultValues: {
      eveningCheckoutTime: setting.eveningCheckoutTime,
      morningCheckoutTime: setting.morningCheckoutTime,
      checkoutAllowanceMinutes: setting.checkoutAllowanceMinutes,
      restPeriodEndTime: setting.restPeriodEndTime,
      revision: setting.revision,
    },
    validators: { onSubmit: attendanceAutoCheckoutSchema },
    onSubmit: async ({ value }) => {
      const result = await mutation.mutateAsync(value).catch(() => null)
      if (!result?.ok) {
        toast.error(result?.message ?? 'პარამეტრი ვერ შეინახა.')
        return
      }
      toast.success('ავტომატური გასვლისა და დასვენების დრო შენახულია.')
      await client.invalidateQueries({ queryKey: ['attendance-configuration'] })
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
      <FieldGroup>
        <form.Field name="checkoutAllowanceMinutes">
          {(field) => (
            <Field data-invalid={!field.state.meta.isValid}>
              <FieldLabel htmlFor="attendance-checkout-allowance">
                განრიგის დასრულების შემდეგ (წუთი)
                <span aria-hidden="true" className="text-destructive">
                  *
                </span>
              </FieldLabel>
              <Input
                id="attendance-checkout-allowance"
                type="number"
                inputMode="numeric"
                min={0}
                max={240}
                step={1}
                className="h-control-md w-28 tabular-nums"
                required
                aria-describedby="attendance-checkout-allowance-description attendance-checkout-allowance-error"
                aria-invalid={!field.state.meta.isValid}
                value={Number.isNaN(field.state.value) ? '' : field.state.value}
                onChange={(event) =>
                  field.handleChange(event.target.valueAsNumber)
                }
                onBlur={field.handleBlur}
              />
              <FieldDescription id="attendance-checkout-allowance-description">
                სამუშაო დღეს სესია განრიგის დასრულებიდან ამდენი წუთის შემდეგ
                სრულდება. მაგალითად, 18:00-მდე განრიგით და 15 წუთით სესია
                18:15-ზე სრულდება. დამტკიცებული ადრე წასვლის დღეს დრო
                დამტკიცებული წასვლიდან ითვლება.
              </FieldDescription>
              <FieldError
                id="attendance-checkout-allowance-error"
                errors={field.state.meta.errors}
              />
            </Field>
          )}
        </form.Field>
        {checkoutFields.map(({ name, id, label, description }) => (
          <form.Field key={name} name={name}>
            {(field) => (
              <Field data-invalid={!field.state.meta.isValid}>
                <FieldLabel htmlFor={id}>
                  {label}
                  <span aria-hidden="true" className="text-destructive">
                    *
                  </span>
                </FieldLabel>
                <TimeInput
                  id={id}
                  className="h-control-md w-28 tabular-nums"
                  required
                  aria-describedby={`${id}-description ${id}-error`}
                  aria-invalid={!field.state.meta.isValid}
                  value={field.state.value}
                  onChange={field.handleChange}
                  onBlur={field.handleBlur}
                />
                <FieldDescription id={`${id}-description`}>
                  {description}
                </FieldDescription>
                <FieldError
                  id={`${id}-error`}
                  errors={field.state.meta.errors}
                />
              </Field>
            )}
          </form.Field>
        ))}
        <Alert variant="info" role="note" id="attendance-auto-checkout-info">
          <IconInfoCircle aria-hidden="true" />
          <AlertDescription>
            წესი ყველა თანამშრომელზე ერთნაირად ვრცელდება, ხელფასის ტიპის
            მიუხედავად. ავტომატურად დასრულებული სესია გადასამოწმებლად
            მოინიშნება, ხელახლა დაწყება კი დასვენების პერიოდის შემდეგ შეიძლება.
            გასვლის დროების ცვლილება ახალ სესიებზე ვრცელდება.
          </AlertDescription>
        </Alert>
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(pending) => (
            <Button
              className="relative h-control-md w-full px-8 sm:w-auto sm:min-w-40 sm:self-end"
              depth="raised"
              disabled={pending}
              aria-busy={pending}
              type="submit"
            >
              {pending ? (
                <Spinner className="absolute left-3" aria-hidden="true" />
              ) : null}
              შენახვა
            </Button>
          )}
        </form.Subscribe>
      </FieldGroup>
    </form>
  )
}
