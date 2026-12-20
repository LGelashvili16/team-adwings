import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { IconCalculator, IconRefresh } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { Spinner } from '#/components/ui/spinner'
import { previewBusinessTripPayFn } from '../business-trips.functions'
import { tripShapeIssue } from '../business-trips.rules'
import type { BusinessTripFormValues } from '../business-trips.schemas'
import type { BusinessTripPayPreviewPerson } from '../business-trips.types'
import type { BusinessTripForm } from '../hooks/use-business-trip-form'
import { TripPayBreakdown } from './trip-pay-breakdown'

const FAILED = 'ანაზღაურება ვერ გამოითვალა. სცადეთ ხელახლა.'

/**
 * What each person would be paid for the trip as it stands in the form (task list section 8),
 * priced on the server by the payroll rule. It is calculated on request, not on every change,
 * because new drives are routed for it; after a change the result is marked out of date.
 */
export function TripPayPreview({
  form,
  names,
  tripId,
  revision,
}: {
  form: BusinessTripForm
  names: Readonly<Record<string, string>>
  tripId?: string
  revision?: number
}) {
  const [result, setResult] = useState<{
    snapshot: string
    people: BusinessTripPayPreviewPerson[]
  } | null>(null)
  const [error, setError] = useState('')
  const preview = useMutation({
    mutationFn: (trip: BusinessTripFormValues) =>
      previewBusinessTripPayFn({
        data: tripId ? { tripId, revision, trip } : { trip },
      }),
    retry: false,
  })

  async function calculate() {
    const trip = form.state.values
    setError('')
    try {
      const response = await preview.mutateAsync(trip)
      if (!response.ok) {
        setError(response.message)
        toast.error(response.message)
        return
      }
      setResult({ snapshot: JSON.stringify(trip), people: response.value })
      toast.success('ანაზღაურება გამოითვალა.')
    } catch {
      setError(FAILED)
      toast.error(FAILED)
    }
  }

  return (
    <Card className="shadow-card">
      <CardHeader className="max-sm:flex max-sm:flex-col max-sm:gap-3">
        <CardTitle className="flex items-center gap-2 text-card-title">
          <IconCalculator
            className="size-icon-md text-muted-foreground"
            aria-hidden="true"
          />
          ანაზღაურება
        </CardTitle>
        <CardDescription>
          რამდენს მიიღებს თითოეული, ხელფასის იმავე წესით. ჯერ არაფერი ინახება.
        </CardDescription>
        <CardAction>
          <form.Subscribe
            selector={(state) => ({
              issue:
                state.values.members.length === 0
                  ? 'დაამატეთ თანამშრომლები.'
                  : tripShapeIssue(state.values),
              snapshot: JSON.stringify(state.values),
            })}
          >
            {({ issue, snapshot }) => (
              <Button
                type="button"
                size="sm"
                variant="outline"
                depth="raised"
                disabled={preview.isPending || issue !== null}
                aria-busy={preview.isPending}
                title={issue ?? undefined}
                onClick={() => void calculate()}
              >
                {preview.isPending ? (
                  <Spinner aria-hidden="true" data-icon="inline-start" />
                ) : result ? (
                  <IconRefresh data-icon="inline-start" aria-hidden="true" />
                ) : (
                  <IconCalculator data-icon="inline-start" aria-hidden="true" />
                )}
                {result && result.snapshot !== snapshot
                  ? 'ხელახლა გამოთვლა'
                  : 'გამოთვლა'}
              </Button>
            )}
          </form.Subscribe>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {error ? (
          <Alert variant="destructive" role="alert">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {result ? (
          <form.Subscribe selector={(state) => JSON.stringify(state.values)}>
            {(snapshot) => (
              <TripPayBreakdown
                people={result.people}
                names={names}
                stale={snapshot !== result.snapshot}
              />
            )}
          </form.Subscribe>
        ) : (
          <p className="text-caption">
            დააჭირეთ „გამოთვლას“: დღეების ანაზღაურება, მივლინება და გზა
            თითოეულისთვის.
          </p>
        )}
      </CardContent>
    </Card>
  )
}
