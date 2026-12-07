import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { UseQueryResult } from '@tanstack/react-query'
import { IconBeach } from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Skeleton } from '#/components/ui/skeleton'
import { formatGeorgianDate } from '#/lib/date-format'
import {
  compactDayMonth,
  georgianWeekday,
} from '../company-non-working-days.presentation'
import type { getCompanyNonWorkingDays } from '../company-non-working-days.functions'
import { companyNonWorkingDaysOptions } from '../company-non-working-days.queries'
import { followingDate } from '../scheduling.rules'
import type { CompanyNonWorkingDay } from '../company-non-working-days.types'
import { AddNonWorkingDayDialog } from './add-non-working-day-dialog'
import { RemoveNonWorkingDayDialog } from './remove-non-working-day-dialog'

/** Company-wide rest days of one year, with tools to add one-off days or the official holidays. */
export function CompanyNonWorkingDaysCard({
  actorId,
  today,
}: {
  actorId: string
  /** Company-local date from the schedule settings; picks the initial year. */
  today: string
}) {
  const currentYear = Number(today.slice(0, 4))
  const [year, setYear] = useState(currentYear)
  const query = useQuery({
    ...companyNonWorkingDaysOptions(actorId, year),
    placeholderData: keepPreviousData,
  })
  const yearOptions = [-1, 0, 1, 2].map((offset) => {
    const value = String(currentYear + offset)
    return { value, label: value }
  })

  return (
    <Card className="max-w-4xl rounded-2xl shadow-card [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
      <CardHeader className="border-b border-border/60">
        <CardTitle className="flex items-center gap-3 text-card-title">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-muted/70 text-muted-foreground">
            <IconBeach className="size-4" aria-hidden="true" />
          </span>
          კომპანიის დასვენების დღეები
        </CardTitle>
        <CardDescription>
          მონიშნულ დღეებში ყველა თანამშრომელი ისვენებს. გამოუცხადებლობა არ
          ფიქსირდება, ხოლო ამ დღეს მუშაობა დასვენების დღის წესით ანაზღაურდება.
        </CardDescription>
        <CardAction>
          <Select
            items={yearOptions}
            value={String(year)}
            onValueChange={(value) => {
              const parsed = Number(value)
              if (Number.isInteger(parsed)) setYear(parsed)
            }}
          >
            <SelectTrigger aria-label="წელი" className="w-28">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {yearOptions.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </CardAction>
      </CardHeader>
      <CardContent>
        <NonWorkingDaysBody actorId={actorId} year={year} query={query} />
      </CardContent>
    </Card>
  )
}

function NonWorkingDaysBody({
  actorId,
  year,
  query,
}: {
  actorId: string
  year: number
  query: UseQueryResult<Awaited<ReturnType<typeof getCompanyNonWorkingDays>>>
}) {
  if (query.isPending)
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="დასვენების დღეები იტვირთება"
      >
        <div aria-hidden="true" className="flex flex-col gap-3">
          <Skeleton className="h-8 w-72 rounded-xl" />
          <Skeleton className="h-16 w-full rounded-xl" />
          <Skeleton className="h-16 w-full rounded-xl" />
        </div>
      </div>
    )
  const result = query.data
  if (query.isError || !result?.ok)
    return (
      <Alert variant="destructive">
        <AlertDescription>
          {result && !result.ok
            ? result.message
            : 'დასვენების დღეები ვერ ჩაიტვირთა.'}
        </AlertDescription>
      </Alert>
    )

  const { today, days } = result.value
  const tomorrow = followingDate(today)
  const yearStart = `${year}-01-01`
  const firstAllowedDate = yearStart > tomorrow ? yearStart : tomorrow
  // A year whose last day has passed (or is today) has no date left to change.
  const yearClosed = firstAllowedDate > `${year}-12-31`
  const busy = query.isFetching

  return (
    <div className="flex flex-col gap-4" aria-busy={busy}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {year} წელს მონიშნულია {days.length} დღე
        </p>
        <div className="flex flex-wrap gap-2">
          <AddNonWorkingDayDialog
            actorId={actorId}
            firstAllowedDate={firstAllowedDate}
            markedDates={new Set(days.map((day) => day.date))}
            disabled={yearClosed || busy}
          />
        </div>
      </div>
      {days.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
          ამ წელს დასვენების დღეები არ არის მონიშნული.
        </p>
      ) : (
        <ul
          aria-label={`${year} წლის დასვენების დღეები`}
          className="flex flex-col gap-2"
        >
          {days.map((day) => (
            <NonWorkingDayRow
              key={day.id}
              actorId={actorId}
              day={day}
              today={today}
            />
          ))}
        </ul>
      )}
    </div>
  )
}

function NonWorkingDayRow({
  actorId,
  day,
  today,
}: {
  actorId: string
  day: CompanyNonWorkingDay
  today: string
}) {
  const { day: dayOfMonth, month } = compactDayMonth(day.date)
  return (
    <li className="flex items-center gap-3 rounded-xl border border-border/60 bg-card px-3 py-2.5">
      <div
        aria-hidden="true"
        className="flex size-11 shrink-0 flex-col items-center justify-center rounded-lg bg-muted/70 leading-none"
      >
        <span className="text-base font-semibold tabular-nums">
          {dayOfMonth}
        </span>
        <span className="text-[11px] text-muted-foreground">{month}</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="truncate text-sm font-medium">{day.name}</p>
        <p className="truncate text-xs text-muted-foreground">
          <span className="sr-only">{formatGeorgianDate(day.date)}, </span>
          {georgianWeekday(day.date)} · დაამატა {day.addedByName}
        </p>
      </div>
      {day.removable ? (
        <RemoveNonWorkingDayDialog actorId={actorId} day={day} />
      ) : (
        <Badge variant="default">
          {day.date === today ? 'დღეს' : 'გასული'}
        </Badge>
      )}
    </li>
  )
}
