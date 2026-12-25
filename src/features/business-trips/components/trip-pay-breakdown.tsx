import { cn } from 'cn'
import { Avatar, AvatarFallback } from '#/components/ui/avatar'
import { Badge } from '#/components/ui/badge'
import {
  formatTripDuration,
  formatTripMoney,
  tripPersonInitials,
} from '../business-trips.presentation'
import type { BusinessTripPayPreviewPerson } from '../business-trips.types'

const salaryKindLabels: Record<
  NonNullable<BusinessTripPayPreviewPerson['salaryKind']>,
  string
> = {
  hourly: 'საათობრივი',
  monthly: 'ფიქსირებული',
  mixed: 'შეცვლილი პირობა',
}

/**
 * One column template shared by the header and every row, so the amounts line up like a table
 * on wide screens while the name column takes the spare width. Rows use it through subgrid.
 */
const COLUMNS = '@3xl:grid-cols-[minmax(0,1fr)_6rem_8.5rem_6.5rem_7rem_7rem]'

/** The three parts of a trip's cost, in the order they are shown and stacked in the bar. */
const PARTS = [
  {
    label: 'დღეების ანაზღაურება',
    tone: 'bg-primary',
    pick: (person: BusinessTripPayPreviewPerson) =>
      person.dayPayMinor + person.restDayPayMinor,
  },
  {
    label: 'მივლინება',
    tone: 'bg-primary/55',
    pick: (person: BusinessTripPayPreviewPerson) => person.allowanceMinor,
  },
  {
    label: 'გზა',
    tone: 'bg-primary/25',
    pick: (person: BusinessTripPayPreviewPerson) => person.travelAmountMinor,
  },
] as const

/**
 * The calculated pay: the trip's total with its split on top, then one grouped row per person.
 * On a phone each person reads like a receipt (label left, amount right); once the card is wide (a container query, so a narrow card in a wide window still stacks)
 * the same rows become aligned columns under a single header.
 */
export function TripPayBreakdown({
  people,
  names,
  stale,
}: {
  people: readonly BusinessTripPayPreviewPerson[]
  names: Readonly<Record<string, string>>
  stale: boolean
}) {
  return (
    <div className="@container flex flex-col gap-4" aria-live="polite">
      {stale ? (
        <Badge
          variant="yellow"
          className="h-auto min-h-5 w-fit max-w-full whitespace-normal py-0.5 text-left leading-snug"
        >
          ფორმა შეიცვალა: თანხები ძველია
        </Badge>
      ) : null}
      {/* Out-of-date amounts stay readable but recede until they are recalculated. */}
      <div
        className={cn(
          'flex flex-col gap-4 transition-opacity motion-reduce:transition-none',
          stale && 'opacity-60',
        )}
      >
        <TripPaySummary people={people} />
        <div className="overflow-hidden rounded-xl border bg-card">
          <div
            aria-hidden="true"
            className={cn(
              'hidden gap-4 border-b bg-muted/40 px-4 py-2 text-caption font-medium @3xl:grid',
              COLUMNS,
            )}
          >
            <span>თანამშრომელი</span>
            <span className="text-right">დღეები</span>
            {PARTS.map((part) => (
              <span key={part.label} className="text-right">
                {part.label}
              </span>
            ))}
            <span className="text-right">სულ</span>
          </div>
          <ul
            aria-label="ანაზღაურება თანამშრომლების მიხედვით"
            className="divide-y"
          >
            {people.map((person) => (
              <TripPayPersonRow
                key={person.employeeId}
                person={person}
                name={names[person.employeeId] ?? 'თანამშრომელი'}
              />
            ))}
          </ul>
        </div>
      </div>
      <p className="text-caption">
        საათობრივის დღეების ანაზღაურება ხელფასში ჩაითვლება, დანარჩენი სვეტში
        „მივლინება“. თანხები ზუსტდება ხელფასის ან განრიგის ცვლილებისას.
      </p>
    </div>
  )
}

function TripPaySummary({
  people,
}: {
  people: readonly BusinessTripPayPreviewPerson[]
}) {
  const parts = PARTS.map((part) => ({
    ...part,
    amount: people.reduce((total, person) => total + part.pick(person), 0),
  }))
  const total = people.reduce((sum, person) => sum + person.totalMinor, 0)
  return (
    <section
      aria-label="ჯამი"
      className="flex flex-col gap-4 rounded-xl bg-muted/50 p-4 @xl:flex-row @xl:items-end @xl:justify-between @xl:gap-8"
    >
      <div className="flex flex-col gap-1">
        <span className="text-caption">სულ · {people.length} თანამშრომელი</span>
        <span className="text-metric">{formatTripMoney(total)}</span>
      </div>
      <div className="flex flex-col gap-3 @xl:min-w-xs">
        {/* The bar is a visual aid only: every part is named with its amount below it. */}
        {total > 0 ? (
          <div
            aria-hidden="true"
            className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-muted"
          >
            {parts.map((part) =>
              part.amount > 0 ? (
                <span
                  key={part.label}
                  className={part.tone}
                  style={{ width: `${(part.amount / total) * 100}%` }}
                />
              ) : null,
            )}
          </div>
        ) : null}
        <dl className="flex flex-col gap-2 @xl:flex-row @xl:gap-8">
          {parts.map((part) => (
            <div
              key={part.label}
              className="flex items-center justify-between gap-3 @xl:flex-col @xl:items-start @xl:gap-0.5"
            >
              <dt className="flex items-center gap-1.5 text-sm text-muted-foreground @xl:text-xs">
                <span
                  aria-hidden="true"
                  className={cn('size-2 shrink-0 rounded-full', part.tone)}
                />
                <span className="whitespace-nowrap">{part.label}</span>
              </dt>
              <dd className="text-sm font-medium tabular-nums">
                {formatTripMoney(part.amount)}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}

function TripPayPersonRow({
  person,
  name,
}: {
  person: BusinessTripPayPreviewPerson
  name: string
}) {
  return (
    <li
      className={cn(
        'grid gap-3 px-4 py-3.5 @3xl:items-center @3xl:gap-4',
        COLUMNS,
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        <Avatar aria-hidden="true">
          <AvatarFallback>{tripPersonInitials(name)}</AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="truncate font-medium">{name}</span>
          {person.salaryKind ? (
            <span className="text-caption">
              {salaryKindLabels[person.salaryKind]}
            </span>
          ) : null}
          {/* Explains why a fixed salary's day amount is small: it is only the rest-day extra. */}
          {person.salaryKind === 'monthly' ? (
            <span className="text-caption">
              სამუშაო დღეები ფიქსირებული ხელფასით ანაზღაურდება
            </span>
          ) : null}
          {/* Each cause names what HR sets up so those days are paid. */}
          {person.daysWithoutEmployment > 0 ? (
            <Badge
              variant="orange"
              className="h-auto min-h-5 w-fit max-w-full whitespace-normal py-0.5 text-left leading-snug"
            >
              {person.daysWithoutEmployment} დღე: დასაქმება არ არის
              რეგისტრირებული
            </Badge>
          ) : null}
          {person.daysWithoutSalary > 0 ? (
            <Badge
              variant="orange"
              className="h-auto min-h-5 w-fit max-w-full whitespace-normal py-0.5 text-left leading-snug"
            >
              {person.daysWithoutSalary} დღე: ხელფასის პირობა არ არის
            </Badge>
          ) : null}
        </div>
      </div>
      <dl className="flex flex-col gap-1.5 ps-11 @3xl:col-span-5 @3xl:grid @3xl:grid-cols-subgrid @3xl:ps-0">
        <Figure
          label="დღეები"
          value={String(person.days)}
          note={
            person.restDays > 0 ? `${person.restDays} დასვენების` : undefined
          }
        />
        <Figure
          label={PARTS[0].label}
          value={formatTripMoney(PARTS[0].pick(person))}
        />
        <Figure
          label={PARTS[1].label}
          value={formatTripMoney(PARTS[1].pick(person))}
        />
        <Figure
          label={PARTS[2].label}
          value={formatTripMoney(PARTS[2].pick(person))}
          note={formatTripDuration(person.travelSeconds)}
        />
        <Figure
          label="სულ"
          value={formatTripMoney(person.totalMinor)}
          emphasis
        />
      </dl>
    </li>
  )
}

/**
 * One labelled amount. The label is visible on a phone and read by screen readers everywhere;
 * from a wide card the shared header row shows it once instead.
 */
function Figure({
  label,
  value,
  note,
  emphasis = false,
}: {
  label: string
  value: string
  note?: string
  emphasis?: boolean
}) {
  return (
    <div
      className={cn(
        'flex items-baseline justify-between gap-3 @3xl:block @3xl:text-right',
        emphasis && 'mt-1 border-t pt-2.5 @3xl:mt-0 @3xl:border-0 @3xl:pt-0',
      )}
    >
      <dt
        className={cn(
          'text-sm text-muted-foreground @3xl:sr-only',
          emphasis && 'font-medium text-foreground',
        )}
      >
        {label}
      </dt>
      <dd className="text-right tabular-nums">
        <span
          className={cn('block text-sm', emphasis && 'text-base font-semibold')}
        >
          {value}
        </span>
        {note ? <span className="block text-caption">{note}</span> : null}
      </dd>
    </div>
  )
}
