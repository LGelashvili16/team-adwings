import type { z } from 'zod'
import { useForm } from '@tanstack/react-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useServerFn } from '@tanstack/react-start'
import { toast } from 'sonner'
import { IconInfoCircle } from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { Button } from '#/components/ui/button'
import { Spinner } from '#/components/ui/spinner'
import { updateAttendanceStartGrace } from '../attendance.functions'
import { MAX_START_GRACE_MINUTES } from '../attendance.rules'
import { attendanceStartGraceSchema } from '../attendance.schemas'

type StartGraceValues = z.infer<typeof attendanceStartGraceSchema>
type GraceField = 'lateStartGraceMinutes' | 'earlyStartGraceMinutes'

const graceFields: Array<{ name: GraceField; id: string; label: string }> = [
  {
    name: 'lateStartGraceMinutes',
    id: 'attendance-late-grace',
    label: 'დაგვიანების დასაშვები ზღვარი (წუთი)',
  },
  {
    name: 'earlyStartGraceMinutes',
    id: 'attendance-early-grace',
    label: 'ადრე მოსვლის დასაშვები ზღვარი (წუთი)',
  },
]

export function AttendanceStartGraceForm({
  setting,
}: {
  setting: StartGraceValues
}) {
  const call = useServerFn(updateAttendanceStartGrace)
  const client = useQueryClient()
  const mutation = useMutation({
    mutationFn: (data: StartGraceValues) => call({ data }),
    retry: false,
  })
  const form = useForm({
    defaultValues: {
      lateStartGraceMinutes: setting.lateStartGraceMinutes,
      earlyStartGraceMinutes: setting.earlyStartGraceMinutes,
      revision: setting.revision,
    },
    validators: { onSubmit: attendanceStartGraceSchema },
    onSubmit: async ({ value }) => {
      const result = await mutation.mutateAsync(value).catch(() => null)
      if (!result?.ok) {
        toast.error(result?.message ?? 'პარამეტრი ვერ შეინახა.')
        return
      }
      toast.success('დაგვიანებისა და ადრე მოსვლის ზღვარი შენახულია.')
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
        {graceFields.map(({ name, id, label }) => (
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
                  min={0}
                  max={MAX_START_GRACE_MINUTES}
                  aria-describedby={`attendance-grace-info ${id}-error`}
                  value={
                    Number.isNaN(field.state.value) ? '' : field.state.value
                  }
                  onChange={(event) =>
                    field.handleChange(event.target.valueAsNumber)
                  }
                  onBlur={field.handleBlur}
                  aria-invalid={!field.state.meta.isValid}
                />
                <FieldError
                  id={`${id}-error`}
                  errors={field.state.meta.errors}
                />
              </Field>
            )}
          </form.Field>
        ))}
        <Alert variant="info" role="note" id="attendance-grace-info">
          <IconInfoCircle aria-hidden="true" />
          <AlertDescription>
            ზღვრის ფარგლებში მოსვლა არ აღინიშნება გვიან ან ადრე დაწყებად და ადრე
            მოსვლის დრო განრიგს გარეთ არ ჩაითვლება. ზღვრის გადაჭარბებისას
            გადახრა სრულად აღირიცხება. ნამუშევარი საათები არ იცვლება. ღამის
            ცვლის დაწყებამდე ადრე მოსვლის ზღვარში მოსვლა ცვლად ითვლება და არა
            ღამის სესიად. ცვლილება ახალ ჩანაწერებზე ვრცელდება (ნაგულისხმევად 15
            და 5 წუთი, 0 თიშავს ზღვარს).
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
