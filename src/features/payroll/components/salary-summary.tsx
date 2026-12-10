import type { ReactNode } from 'react'
import {
  IconCalendarClock,
  IconCalendarEvent,
  IconCoins,
  IconWallet,
} from '@tabler/icons-react'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { Card, CardHeader, CardTitle, CardContent } from '#/components/ui/card'
import { Badge } from '#/components/ui/badge'
import { formatGeorgianDate } from '#/lib/date-format'
import { cn } from '#/lib/utils'
import {
  formatSalary,
  salaryKindLabels,
  salaryBasisLabels,
} from '../salary.presentation'
import type { SalaryEmployee, SalaryTerm } from '../salary.types'

function SalaryTermSummary({
  term,
  scheduled = false,
  personal = false,
}: {
  term: SalaryTerm
  scheduled?: boolean
  personal?: boolean
}) {
  return (
    <div
      className={cn(
        'flex w-full min-w-0 flex-col gap-group-gap',
        personal &&
          'md:grid md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-6',
      )}
    >
      <div className="flex min-w-0 flex-col items-start gap-2.5">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <p
            className={cn(
              'min-w-0 font-semibold tracking-tight wrap-anywhere tabular-nums',
              scheduled ? 'text-2xl' : 'text-metric',
              personal && 'text-3xl leading-none sm:text-4xl lg:text-5xl',
            )}
          >
            {formatSalary(term)}
          </p>
          <span className="text-caption font-medium md:text-sm">
            {term.kind === 'monthly' ? 'თვეში' : 'საათში'}
          </span>
        </div>
        {!personal ? (
          <Badge
            variant={scheduled ? 'outline' : 'green'}
            className="h-auto max-w-full whitespace-normal"
          >
            {salaryKindLabels[term.kind]}
          </Badge>
        ) : null}
      </div>
      <dl
        className={cn(
          'grid',
          personal
            ? 'grid-cols-1 gap-control-gap sm:grid-cols-2'
            : 'gap-group-gap border-t border-border/70 pt-3.5 sm:grid-cols-2',
        )}
      >
        <div
          className={cn(
            'min-w-0',
            personal &&
              'flex items-start gap-2.5 rounded-xl border border-border/70 bg-muted/25 px-3.5 py-3',
          )}
        >
          {personal ? (
            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-background text-muted-foreground ring-1 ring-border/70">
              <IconCoins className="size-icon-sm" aria-hidden="true" />
            </span>
          ) : null}
          <div className="min-w-0">
            <dt className="text-caption">თანხის ტიპი</dt>
            <dd className="mt-0.5 text-xs font-semibold wrap-anywhere md:text-sm">
              {salaryBasisLabels[term.amountBasis]}
            </dd>
          </div>
        </div>
        <div
          className={cn(
            'min-w-0',
            personal &&
              'flex items-start gap-2.5 rounded-xl border border-border/70 bg-muted/25 px-3.5 py-3',
          )}
        >
          {personal ? (
            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-background text-muted-foreground ring-1 ring-border/70">
              <IconCalendarEvent className="size-icon-sm" aria-hidden="true" />
            </span>
          ) : null}
          <div className="min-w-0">
            <dt className="text-caption">ამოქმედების თარიღი</dt>
            <dd className="mt-0.5 text-xs font-semibold tabular-nums md:text-sm">
              <time dateTime={term.effectiveFrom}>
                {formatGeorgianDate(term.effectiveFrom)}
              </time>
            </dd>
          </div>
        </div>
      </dl>
    </div>
  )
}

export function SalarySummary({
  employee,
  personal = false,
  extra,
}: {
  employee: SalaryEmployee
  personal?: boolean
  extra?: ReactNode
}) {
  const next = employee.next
  return (
    <div
      className={cn(
        'grid min-w-0 gap-group-gap',
        !personal &&
          (extra
            ? 'lg:grid-cols-3'
            : 'lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]'),
      )}
    >
      <Card
        className={cn(
          'relative min-w-0 overflow-hidden rounded-2xl [--card-spacing:--spacing(4)] md:[--card-spacing:--spacing(5)]',
          personal && 'gap-group-gap md:[--card-spacing:--spacing(6)]',
        )}
      >
        {personal ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -left-16 size-64 rounded-full bg-primary/8 blur-3xl dark:bg-primary/10"
          />
        ) : null}
        <CardHeader className="relative flex flex-wrap items-center justify-between gap-control-gap">
          <CardTitle className="text-card-title flex items-center gap-control-gap">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary ring-1 ring-inset ring-primary/20 md:size-9 md:rounded-xl">
              <IconWallet
                className="size-icon-md md:size-icon-lg"
                aria-hidden="true"
              />
            </span>
            <h2>მოქმედი ხელფასი</h2>
          </CardTitle>
          {personal && employee.current ? (
            <Badge
              variant="green"
              className="h-auto max-w-full whitespace-normal"
            >
              {salaryKindLabels[employee.current.kind]}
            </Badge>
          ) : null}
        </CardHeader>
        <CardContent className="relative flex flex-col items-start gap-group-gap [&>dl]:w-full">
          {employee.current ? (
            <SalaryTermSummary term={employee.current} personal={personal} />
          ) : (
            <>
              <Badge
                variant="yellow"
                className="h-auto max-w-full whitespace-normal"
              >
                ხელფასი არ არის განსაზღვრული
              </Badge>
              <p className="text-body text-muted-foreground">
                {personal
                  ? 'ამ თარიღისთვის ხელფასი მითითებული არ არის. დასაზუსტებლად მიმართეთ ბუღალტერს ან ადმინისტრატორს.'
                  : 'ამ თანამშრომლისთვის მოქმედი ხელფასი ჯერ არ არის განსაზღვრული.'}
              </p>
            </>
          )}
        </CardContent>
      </Card>
      {personal ? (
        next && (
          <Alert
            variant="info"
            role="status"
            className="rounded-2xl px-4 py-3.5 sm:px-5"
          >
            <IconCalendarClock aria-hidden="true" />
            <AlertTitle>დაგეგმილი ცვლილება</AlertTitle>
            <AlertDescription className="flex flex-wrap gap-x-4 gap-y-1">
              <span>
                ამოქმედების თარიღი{' '}
                <time dateTime={next.effectiveFrom} className="tabular-nums">
                  {formatGeorgianDate(next.effectiveFrom)}
                </time>
              </span>
              <strong className="font-medium text-foreground tabular-nums">
                {formatSalary(next)}{' '}
                {next.kind === 'monthly' ? 'თვეში' : 'საათში'} ·{' '}
                {salaryBasisLabels[next.amountBasis]}
              </strong>
            </AlertDescription>
          </Alert>
        )
      ) : (
        <Card className="min-w-0 rounded-2xl [--card-spacing:--spacing(4)] md:[--card-spacing:--spacing(5)]">
          <CardHeader>
            <CardTitle className="text-card-title flex items-center gap-control-gap">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground md:size-9 md:rounded-xl">
                <IconCalendarClock
                  className="size-icon-md md:size-icon-lg"
                  aria-hidden="true"
                />
              </span>
              <h2>დაგეგმილი ცვლილება</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col items-start gap-group-gap [&>dl]:w-full">
            {next ? (
              <SalaryTermSummary term={next} scheduled />
            ) : (
              <p className="text-caption w-full rounded-xl border border-dashed border-border bg-muted/20 px-4 py-3 md:text-sm">
                მომდევნო ცვლილება არ არის დაგეგმილი.
              </p>
            )}
          </CardContent>
        </Card>
      )}
      {!personal ? extra : null}
    </div>
  )
}
