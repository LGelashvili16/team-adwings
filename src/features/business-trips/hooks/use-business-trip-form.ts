import { useRef, useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { saveBusinessTripFn } from '../business-trips.functions'
import { businessTripsKey } from '../business-trips.queries'
import { businessTripFormSchema } from '../business-trips.schemas'
import type { BusinessTripFormValues } from '../business-trips.schemas'

const SAVE_FAILED =
  'მივლინება ვერ შეინახა. გადაამოწმეთ წვდომა და სცადეთ ხელახლა.'

/**
 * The create and edit form of a trip. Saving routes the drives on the server, so the button stays
 * busy until the routes are stored. When the trip's first or last day moves, the first stop and
 * the people who had the old trip dates move with it, so the dates stay consistent.
 */
export function useBusinessTripForm({
  initial,
  tripId,
  revision,
  onSaved,
}: {
  initial: BusinessTripFormValues
  tripId?: string
  revision?: number
  onSaved: (tripId: string) => void
}) {
  const client = useQueryClient()
  const [error, setError] = useState('')
  const range = useRef({ start: initial.startDate, end: initial.endDate })
  const mutation = useMutation({
    mutationFn: (trip: BusinessTripFormValues) =>
      saveBusinessTripFn({
        data: tripId ? { tripId, revision, trip } : { trip },
      }),
    retry: false,
  })
  const form = useForm({
    defaultValues: initial,
    validators: { onSubmit: businessTripFormSchema },
    onSubmit: async ({ value }) => {
      setError('')
      try {
        const result = await mutation.mutateAsync(value)
        if (!result.ok) {
          setError(result.message)
          toast.error(result.message)
          return
        }
        toast.success(tripId ? 'მივლინება შეინახა.' : 'მივლინება შეიქმნა.')
        await client.invalidateQueries({ queryKey: businessTripsKey })
        onSaved(result.value.tripId)
      } catch {
        setError(SAVE_FAILED)
        toast.error(SAVE_FAILED)
      }
    },
  })

  /** Moves the first stop and the people who had the old trip dates to the new ones. */
  function followTripDates(next: { start?: string; end?: string }) {
    const previous = range.current
    const values = form.state.values
    if (next.start && values.stops.length > 0)
      form.setFieldValue('stops[0].arrivalDate', next.start)
    values.members.forEach((member, index) => {
      if (
        next.start &&
        (member.startDate === previous.start || member.startDate < next.start)
      )
        form.setFieldValue(`members[${index}].startDate`, next.start)
      if (
        next.end &&
        (member.endDate === previous.end || member.endDate > next.end)
      )
        form.setFieldValue(`members[${index}].endDate`, next.end)
    })
    range.current = {
      start: next.start ?? previous.start,
      end: next.end ?? previous.end,
    }
  }

  return { form, error, pending: mutation.isPending, followTripDates }
}

export type BusinessTripForm = ReturnType<typeof useBusinessTripForm>['form']
