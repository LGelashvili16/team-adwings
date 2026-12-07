import { useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { IconPlus } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { Spinner } from '#/components/ui/spinner'
import { addNonWorkingDays } from '../company-non-working-days.functions'
import { companyNonWorkingDaysKey } from '../company-non-working-days.queries'
import { datesInRange } from '../company-non-working-days.rules'
import { followingDate } from '../scheduling.rules'
import { nonWorkingDayRangeFormSchema } from '../company-non-working-days.schemas'
import { NonWorkingDateRangeInput } from './non-working-date-range-input'

/** Starts on the first allowed date that is not already a rest day. */
function emptyForm(firstAllowedDate: string, markedDates: ReadonlySet<string>) {
  let date = firstAllowedDate
  while (markedDates.has(date)) date = followingDate(date)
  return { range: { startDate: date, endDate: date }, name: '' }
}

/** Marks one future date or a range of dates, such as New Year days, as rest days for everyone. */
export function AddNonWorkingDayDialog({
  actorId,
  firstAllowedDate,
  markedDates,
  disabled,
}: {
  actorId: string
  /** Earliest date the form offers: tomorrow, or the start of a later selected year. */
  firstAllowedDate: string
  markedDates: ReadonlySet<string>
  disabled: boolean
}) {
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const mutation = useMutation({
    mutationFn: (days: Array<{ date: string; name: string }>) =>
      addNonWorkingDays({ data: { days } }),
    retry: false,
  })
  const form = useForm({
    defaultValues: emptyForm(firstAllowedDate, markedDates),
    validators: { onSubmit: nonWorkingDayRangeFormSchema },
    onSubmit: async ({ value }) => {
      const { range, name } = nonWorkingDayRangeFormSchema.parse(value)
      try {
        const result = await mutation.mutateAsync(
          datesInRange(range.startDate, range.endDate).map((date) => ({
            date,
            name,
          })),
        )
        if (!result.ok) {
          toast.error(result.message)
          return
        }
        setOpen(false)
        await client.invalidateQueries({
          queryKey: companyNonWorkingDaysKey(actorId),
        })
        toast.success(
          result.value.added === 1
            ? 'დასვენების დღე დაემატა.'
            : `დაემატა ${result.value.added} დასვენების დღე.`,
        )
      } catch {
        toast.error('დასვენების დღე ვერ დაემატა. სცადეთ ხელახლა.')
      }
    },
  })

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (form.state.isSubmitting) return
        // Each opening starts from the page's currently selected year.
        if (next) form.reset(emptyForm(firstAllowedDate, markedDates))
        setOpen(next)
      }}
    >
      <Button
        type="button"
        size="sm"
        depth="raised"
        disabled={disabled}
        onClick={() => {
          form.reset(emptyForm(firstAllowedDate, markedDates))
          setOpen(true)
        }}
      >
        <IconPlus data-icon="inline-start" aria-hidden="true" />
        დამატება
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>დასვენების დღის დამატება</DialogTitle>
          <DialogDescription>
            არჩეულ დღეს ან პერიოდში ყველა თანამშრომელი დაისვენებს, ინდივიდუალური
            განრიგის მიუხედავად.
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void form.handleSubmit()
          }}
        >
          <form.Field name="range">
            {(field) => {
              const invalid = !field.state.meta.isValid
              return (
                <Field data-invalid={invalid}>
                  <FieldLabel htmlFor="non-working-day-range">
                    თარიღი ან პერიოდი
                  </FieldLabel>
                  <NonWorkingDateRangeInput
                    id="non-working-day-range"
                    value={field.state.value}
                    minimum={firstAllowedDate}
                    markedDates={markedDates}
                    disabled={form.state.isSubmitting}
                    invalid={invalid}
                    onChange={field.handleChange}
                    onBlur={field.handleBlur}
                  />
                  <FieldError
                    id="non-working-day-range-error"
                    errors={field.state.meta.errors}
                  />
                </Field>
              )
            }}
          </form.Field>
          <form.Field name="name">
            {(field) => {
              const invalid = !field.state.meta.isValid
              return (
                <Field data-invalid={invalid}>
                  <FieldLabel htmlFor="non-working-day-name">
                    დასახელება
                  </FieldLabel>
                  <Input
                    id="non-working-day-name"
                    maxLength={100}
                    placeholder="მაგ.: საახალწლო დასვენება"
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={invalid}
                    aria-describedby={
                      invalid ? 'non-working-day-name-error' : undefined
                    }
                  />
                  <FieldError
                    id="non-working-day-name-error"
                    errors={field.state.meta.errors}
                  />
                </Field>
              )
            }}
          </form.Field>
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(pending) => (
              <DialogFooter>
                <DialogClose
                  render={
                    <Button
                      type="button"
                      variant="outline"
                      depth="raised"
                      disabled={pending}
                    />
                  }
                >
                  დახურვა
                </DialogClose>
                <Button
                  type="submit"
                  depth="raised"
                  disabled={pending}
                  aria-busy={pending}
                >
                  {pending ? (
                    <Spinner data-icon="inline-start" aria-hidden="true" />
                  ) : (
                    <IconPlus data-icon="inline-start" aria-hidden="true" />
                  )}
                  დამატება
                </Button>
              </DialogFooter>
            )}
          </form.Subscribe>
        </form>
      </DialogContent>
    </Dialog>
  )
}
