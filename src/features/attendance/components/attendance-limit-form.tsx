import type { z } from 'zod'
import { useForm } from '@tanstack/react-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useServerFn } from '@tanstack/react-start'
import { toast } from 'sonner'
import { IconInfoCircle } from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { Button } from '#/components/ui/button'
import { Spinner } from '#/components/ui/spinner'
import { updateAttendanceLimit } from '../attendance.functions'
import { MAX_FIXED_SALARY_CHECKOUT_GRACE_MINUTES } from '../attendance.rules'
import { attendanceLimitSchema } from '../attendance.schemas'

type LimitValues = z.infer<typeof attendanceLimitSchema>

/** One field per automatic checkout rule; the hourly limit also backs up the fixed-salary rule. */
const limitFields = [
  {
    name: 'fixedSalaryCheckoutGraceMinutes',
    id: 'attendance-fixed-salary-grace',
    label:
      'ფიქსირებული ხელფასი: დასაშვები დრო სამუშაო დღის დასრულების შემდეგ (წუთი)',
    description:
      'მაგალითად, 30 წუთის შემთხვევაში 19:00-ზე დასრულებული განრიგით სესია 19:30-ზე დასრულდება. 0 ასრულებს სესიას ზუსტად განრიგის ბოლოს.',
    min: 0,
    max: MAX_FIXED_SALARY_CHECKOUT_GRACE_MINUTES,
  },
  {
    name: 'maxOpenHours',
    id: 'attendance-limit',
    label: 'საათობრივი ხელფასი: უწყვეტი სესიის ზღვარი (საათი)',
    description:
      'ვრცელდება საათობრივ ან ხელფასის გარეშე თანამშრომლებზე, დასვენების დღეებზე და ყველას უსაფრთხოების ზღვრად.',
    min: 8,
    max: 72,
  },
] as const

export function AttendanceLimitForm({ setting }: { setting: LimitValues }) {
  const call = useServerFn(updateAttendanceLimit)
  const client = useQueryClient()
  const mutation = useMutation({
    mutationFn: (data: LimitValues) => call({ data }),
    retry: false,
  })
  const form = useForm({
    defaultValues: {
      maxOpenHours: setting.maxOpenHours,
      fixedSalaryCheckoutGraceMinutes: setting.fixedSalaryCheckoutGraceMinutes,
      revision: setting.revision,
    },
    validators: { onSubmit: attendanceLimitSchema },
    onSubmit: async ({ value }) => {
      const result = await mutation.mutateAsync(value).catch(() => null)
      if (!result?.ok) {
        toast.error(result?.message ?? 'პარამეტრი ვერ შეინახა.')
        return
      }
      toast.success('სამუშაოს ავტომატური დასრულების წესები შენახულია.')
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
        {limitFields.map(({ name, id, label, description, min, max }) => (
          <form.Field key={name} name={name}>
            {(field) => (
              <Field data-invalid={!field.state.meta.isValid}>
                <FieldLabel htmlFor={id}>
                  {label}
                  <span aria-hidden="true" className="text-destructive">
                    *
                  </span>
                </FieldLabel>
                <Input
                  id={id}
                  type="number"
                  className="h-control-md tabular-nums"
                  required
                  min={min}
                  max={max}
                  aria-describedby={`${id}-description ${id}-error`}
                  value={
                    Number.isNaN(field.state.value) ? '' : field.state.value
                  }
                  onChange={(event) =>
                    field.handleChange(event.target.valueAsNumber)
                  }
                  onBlur={field.handleBlur}
                  aria-invalid={!field.state.meta.isValid}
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
        <Alert variant="info" role="note" id="attendance-limit-info">
          <IconInfoCircle aria-hidden="true" />
          <AlertDescription>
            წესი აირჩევა სამუშაო დღეს მოქმედი ხელფასის ტიპით. განრიგის შემდეგ
            ავტომატური დასრულება ჩვეულებრივი გასვლაა და გადამოწმებას არ
            საჭიროებს. თუ თანამშრომელი კვლავ მუშაობს, ხელახლა აფიქსირებს
            შესვლას. საათების ზღვრით დასრულებული ჩანაწერი გადამოწმებაზე გადადის.
            ცვლილება ახალ სესიებზე ვრცელდება.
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
