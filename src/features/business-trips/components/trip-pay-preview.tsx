import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { IconCalculator, IconRefresh } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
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
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { previewBusinessTripPayFn } from '../business-trips.functions'
import { tripShapeIssue } from '../business-trips.rules'
import {
  formatTripDuration,
  formatTripMoney,
} from '../business-trips.presentation'
import type { BusinessTripFormValues } from '../business-trips.schemas'
import type { BusinessTripPayPreviewPerson } from '../business-trips.types'
import type { BusinessTripForm } from '../hooks/use-business-trip-form'

const FAILED = 'ანაზღაურება ვერ გამოითვალა. სცადეთ ხელახლა.'

const salaryKindLabels: Record<
  NonNullable<BusinessTripPayPreviewPerson['salaryKind']>,
  string
> = {
  hourly: 'საათობრივი',
  monthly: 'ფიქსირებული',
  mixed: 'შეცვლილი პირობა',
}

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
      <CardHeader>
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
              <PreviewTable
                people={result.people}
                names={names}
                stale={snapshot !== result.snapshot}
              />
            )}
          </form.Subscribe>
        ) : (
          <p className="text-caption">
            დააჭირეთ „გამოთვლას“: დღის ანაზღაურება, დღიური და მგზავრობა
            თითოეულისთვის.
          </p>
        )}
      </CardContent>
    </Card>
  )
}

function PreviewTable({
  people,
  names,
  stale,
}: {
  people: readonly BusinessTripPayPreviewPerson[]
  names: Readonly<Record<string, string>>
  stale: boolean
}) {
  const sum = (pick: (person: BusinessTripPayPreviewPerson) => number) =>
    people.reduce((total, person) => total + pick(person), 0)
  return (
    <div className="flex flex-col gap-3" aria-live="polite">
      {stale ? (
        <Badge variant="yellow" className="w-fit">
          ფორმა შეიცვალა: თანხები ძველია
        </Badge>
      ) : null}
      <div className="overflow-x-auto rounded-xl border">
        <Table aria-label="მივლინების ანაზღაურება თანამშრომლების მიხედვით">
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead>თანამშრომელი</TableHead>
              <TableHead className="text-right">დღეები</TableHead>
              <TableHead className="text-right">დღის ანაზღაურება</TableHead>
              <TableHead className="text-right">დღიური</TableHead>
              <TableHead className="text-right">მგზავრობა</TableHead>
              <TableHead className="text-right">სულ</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {people.map((person) => (
              <TableRow key={person.employeeId}>
                <TableCell>
                  <div className="flex flex-col gap-1">
                    <span className="font-medium">
                      {names[person.employeeId] ?? 'თანამშრომელი'}
                    </span>
                    <span className="text-caption">
                      {person.salaryKind
                        ? salaryKindLabels[person.salaryKind]
                        : 'ხელფასის პირობა არ არის'}
                    </span>
                    {person.paidDays < person.days ? (
                      <Badge variant="orange" className="w-fit">
                        {person.days - person.paidDays} დღე ანაზღაურების გარეშე
                      </Badge>
                    ) : null}
                  </div>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {person.days}
                  {person.restDays > 0 ? (
                    <span className="block text-caption">
                      {person.restDays} დასვენების
                    </span>
                  ) : null}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatTripMoney(person.dayPayMinor + person.restDayPayMinor)}
                  <span className="block text-caption">
                    {person.salaryKind === 'monthly'
                      ? 'სამუშაო დღეები ხელფასშია'
                      : person.dayPayMinor > 0
                        ? 'ხელფასში'
                        : ''}
                  </span>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatTripMoney(person.allowanceMinor)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatTripMoney(person.travelAmountMinor)}
                  <span className="block text-caption">
                    {formatTripDuration(person.travelSeconds)}
                  </span>
                </TableCell>
                <TableCell className="text-right font-semibold tabular-nums">
                  {formatTripMoney(person.totalMinor)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          {people.length > 1 ? (
            <TableFooter>
              <TableRow>
                <TableCell>სულ</TableCell>
                <TableCell />
                <TableCell className="text-right tabular-nums">
                  {formatTripMoney(
                    sum(
                      (person) => person.dayPayMinor + person.restDayPayMinor,
                    ),
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatTripMoney(sum((person) => person.allowanceMinor))}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatTripMoney(sum((person) => person.travelAmountMinor))}
                </TableCell>
                <TableCell className="text-right font-semibold tabular-nums">
                  {formatTripMoney(sum((person) => person.totalMinor))}
                </TableCell>
              </TableRow>
            </TableFooter>
          ) : null}
        </Table>
      </div>
      <p className="text-caption">
        საათობრივის დღის ანაზღაურება ხელფასში ჩაითვლება, დანარჩენი სვეტში
        „მივლინება“. თანხები ზუსტდება ხელფასის ან განრიგის ცვლილებისას.
      </p>
    </div>
  )
}
