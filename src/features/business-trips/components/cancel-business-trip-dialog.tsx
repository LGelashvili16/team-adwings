import { useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { IconBan } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import { Spinner } from '#/components/ui/spinner'
import { Textarea } from '#/components/ui/textarea'
import { cancelBusinessTripFn } from '../business-trips.functions'
import { businessTripsKey } from '../business-trips.queries'
import { cancelBusinessTripSchema } from '../business-trips.schemas'

const FAILED = 'მივლინება ვერ გაუქმდა. სცადეთ ხელახლა.'
const formSchema = cancelBusinessTripSchema.pick({ reason: true })

/** Cancels a trip with a reason (decision 15); its pay disappears from every month it touched. */
export function CancelBusinessTripDialog({
  tripId,
  revision,
  title,
}: {
  tripId: string
  revision: number
  title: string
}) {
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const mutation = useMutation({
    mutationFn: (reason: string) =>
      cancelBusinessTripFn({ data: { tripId, revision, reason } }),
    retry: false,
  })
  const form = useForm({
    defaultValues: { reason: '' },
    validators: { onSubmit: formSchema },
    onSubmit: async ({ value }) => {
      try {
        const result = await mutation.mutateAsync(value.reason)
        if (!result.ok) {
          toast.error(result.message)
          return
        }
        toast.success('მივლინება გაუქმდა.')
        await client.invalidateQueries({ queryKey: businessTripsKey })
        setOpen(false)
      } catch {
        toast.error(FAILED)
      }
    },
  })
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !mutation.isPending && setOpen(next)}
    >
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="destructive"
            depth="raised"
            className="w-full sm:w-auto"
          />
        }
      >
        <IconBan data-icon="inline-start" aria-hidden="true" />
        გაუქმება
      </DialogTrigger>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-card-title">
            მივლინების გაუქმება
          </DialogTitle>
          <DialogDescription>
            „{title}“ აღარ ანაზღაურდება: ხელფასიდან მოიხსნება დღეები, დღიური და
            მგზავრობა. მივლინება სიაში და ისტორიაში დარჩება.
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-group-gap"
          onSubmit={(event) => {
            event.preventDefault()
            void form.handleSubmit()
          }}
        >
          <form.Field name="reason">
            {(field) => (
              <Field data-invalid={!field.state.meta.isValid}>
                <FieldLabel htmlFor="trip-cancel-reason">
                  მიზეზი
                  <span aria-hidden="true" className="text-destructive">
                    *
                  </span>
                </FieldLabel>
                <Textarea
                  id="trip-cancel-reason"
                  required
                  maxLength={500}
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.target.value)}
                  onBlur={field.handleBlur}
                  aria-invalid={!field.state.meta.isValid}
                  aria-describedby="trip-cancel-reason-error"
                />
                <FieldError
                  id="trip-cancel-reason-error"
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
              დახურვა
            </Button>
            <Button
              type="submit"
              variant="destructive"
              depth="raised"
              disabled={mutation.isPending}
              aria-busy={mutation.isPending}
            >
              {mutation.isPending ? (
                <Spinner aria-hidden="true" data-icon="inline-start" />
              ) : null}
              მივლინების გაუქმება
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
