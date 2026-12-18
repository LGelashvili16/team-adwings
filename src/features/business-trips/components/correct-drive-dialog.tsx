import { useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { IconArrowRight, IconPencil } from '@tabler/icons-react'
import { toast } from 'sonner'
import { z } from 'zod'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { Spinner } from '#/components/ui/spinner'
import { Textarea } from '#/components/ui/textarea'
import { correctBusinessTripDriveFn } from '../business-trips.functions'
import { businessTripsKey } from '../business-trips.queries'
import { correctTripDriveSchema } from '../business-trips.schemas'
import { drivePointLabel } from '../business-trips.presentation'
import type { BusinessTripDrive } from '../business-trips.types'

const FAILED = 'მონაკვეთი ვერ შესწორდა. სცადეთ ხელახლა.'

/** Typed numbers are text in the form and become numbers through the same server schema. */
const formSchema = z.object({
  distanceKm: z
    .string()
    .trim()
    .regex(/^\d{1,4}([.,]\d)?$/, 'მიუთითეთ მანძილი, მაგალითად 348 ან 12,5.'),
  minutes: z
    .string()
    .trim()
    .regex(/^\d{1,4}$/, 'მიუთითეთ მთელი წუთები.'),
  reason: correctTripDriveSchema.shape.reason,
})

/** HR's own distance and drive time for one drive, with an optional reason (decision 14). */
export function CorrectDriveDialog({
  tripId,
  revision,
  drive,
}: {
  tripId: string
  revision: number
  drive: BusinessTripDrive
}) {
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const mutation = useMutation({
    mutationFn: (data: z.input<typeof correctTripDriveSchema>) =>
      correctBusinessTripDriveFn({ data }),
    retry: false,
  })
  const form = useForm({
    defaultValues: {
      distanceKm: (drive.meters / 1000).toFixed(1).replace('.', ','),
      minutes: String(Math.round(drive.seconds / 60)),
      reason: '',
    },
    validators: { onSubmit: formSchema },
    onSubmit: async ({ value }) => {
      const parsed = correctTripDriveSchema.safeParse({
        tripId,
        revision,
        driveId: drive.id,
        distanceKm: Number(value.distanceKm.replace(',', '.')),
        minutes: Number(value.minutes),
        reason: value.reason,
      })
      if (!parsed.success) {
        toast.error(parsed.error.issues[0]?.message ?? FAILED)
        return
      }
      try {
        const result = await mutation.mutateAsync(parsed.data)
        if (!result.ok) {
          toast.error(result.message)
          return
        }
        toast.success('მონაკვეთი შესწორდა.')
        await client.invalidateQueries({ queryKey: businessTripsKey })
        setOpen(false)
      } catch {
        toast.error(FAILED)
      }
    },
  })
  const from = drivePointLabel(drive.fromLabel)
  const to = drivePointLabel(drive.toLabel)

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !mutation.isPending && setOpen(next)}
    >
      <DialogTrigger
        render={
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={`${from} - ${to}: შესწორება`}
            title="შესწორება"
          />
        }
      >
        <IconPencil aria-hidden="true" />
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        className="rounded-2xl sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-1.5 text-card-title">
            {from}
            <IconArrowRight
              className="size-icon-sm shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <span className="sr-only">-</span>
            {to}
          </DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-group-gap"
          onSubmit={(event) => {
            event.preventDefault()
            void form.handleSubmit()
          }}
        >
          <div className="grid grid-cols-2 gap-group-gap">
            <form.Field name="distanceKm">
              {(field) => (
                <Field data-invalid={!field.state.meta.isValid}>
                  <FieldLabel htmlFor="drive-distance">მანძილი, კმ</FieldLabel>
                  <Input
                    id="drive-distance"
                    inputMode="decimal"
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={!field.state.meta.isValid}
                    aria-describedby="drive-distance-error"
                  />
                  <FieldError
                    id="drive-distance-error"
                    errors={field.state.meta.errors}
                  />
                </Field>
              )}
            </form.Field>
            <form.Field name="minutes">
              {(field) => (
                <Field data-invalid={!field.state.meta.isValid}>
                  <FieldLabel htmlFor="drive-minutes">გზა, წუთი</FieldLabel>
                  <Input
                    id="drive-minutes"
                    inputMode="numeric"
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={!field.state.meta.isValid}
                    aria-describedby="drive-minutes-error"
                  />
                  <FieldError
                    id="drive-minutes-error"
                    errors={field.state.meta.errors}
                  />
                </Field>
              )}
            </form.Field>
          </div>
          <form.Field name="reason">
            {(field) => (
              <Field data-invalid={!field.state.meta.isValid}>
                <FieldLabel htmlFor="drive-reason">
                  მიზეზი (არასავალდებულო)
                </FieldLabel>
                <Textarea
                  id="drive-reason"
                  maxLength={500}
                  placeholder="მაგალითად: გზა რემონტზეა, შემოვლითი გზით 40 კმ-ით მეტია."
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.target.value)}
                  onBlur={field.handleBlur}
                  aria-invalid={!field.state.meta.isValid}
                  aria-describedby="drive-reason-error"
                />
                <FieldError
                  id="drive-reason-error"
                  errors={field.state.meta.errors}
                />
              </Field>
            )}
          </form.Field>
          <DialogFooter className="gap-control-gap">
            <Button
              type="button"
              variant="outline"
              depth="raised"
              disabled={mutation.isPending}
              onClick={() => setOpen(false)}
            >
              გაუქმება
            </Button>
            <Button
              type="submit"
              disabled={mutation.isPending}
              aria-busy={mutation.isPending}
            >
              {mutation.isPending ? (
                <Spinner aria-hidden="true" data-icon="inline-start" />
              ) : null}
              შესწორება
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
