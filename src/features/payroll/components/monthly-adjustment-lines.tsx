import { format, parseISO } from 'date-fns'
import { ka } from 'date-fns/locale'
import { IconChevronDown, IconListDetails } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '#/components/ui/popover'
import { formatGeorgianDate } from '#/lib/date-format'
import { monthlyAdjustmentLabels } from '../monthly.rules'
import type { MonthlyAdjustment } from '../monthly.schemas'
import { formatSalary } from '../salary.presentation'

const shortDate = (date: string) =>
  format(parseISO(date), 'd MMM', { locale: ka })

/** Lines in date order; undated legacy lines last. */
export function sortAdjustmentLines(lines: readonly MonthlyAdjustment[]) {
  return [...lines].sort((a, b) =>
    (a.date ?? '9999').localeCompare(b.date ?? '9999'),
  )
}

/** "7 დეკ - 9 დეკ" for the dated lines, one date when they share it, null without dates. */
export function adjustmentDateSpan(lines: readonly MonthlyAdjustment[]) {
  const dates = lines.flatMap((line) => (line.date ? [line.date] : [])).sort()
  const first = dates.at(0)
  const last = dates.at(-1)
  if (!first || !last) return null
  return first === last
    ? shortDate(first)
    : `${shortDate(first)} - ${shortDate(last)}`
}

/**
 * Compact summary of an employee's month lines: how many, over which days, and how many still
 * need a date. The lines themselves open in a popover so a busy row keeps one line of height;
 * the kind totals already sit in their own columns.
 */
export function MonthlyAdjustmentLines({
  employeeName,
  lines: unsorted,
}: {
  employeeName: string
  lines: readonly MonthlyAdjustment[]
}) {
  if (!unsorted.length) return <span className="text-muted-foreground">-</span>
  const lines = sortAdjustmentLines(unsorted)
  const undated = lines.filter((line) => !line.date).length
  const span = adjustmentDateSpan(lines)

  return (
    <div className="flex min-w-40 flex-col items-start gap-1.5">
      <Popover>
        <PopoverTrigger
          render={
            <Button
              variant="ghost"
              // One quiet two-line trigger: it reads as the cell's content and shows it is
              // interactive on hover and focus, without a boxed button in every row.
              className="group/lines -my-1.5 -ml-2 h-auto gap-2.5 px-2 py-1.5 text-left font-normal"
              aria-label={`${employeeName}: ${lines.length} ჩანაწერის ნახვა`}
            />
          }
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border bg-muted/60 text-muted-foreground transition-colors group-hover/lines:text-foreground group-data-[popup-open]/lines:text-foreground">
            <IconListDetails className="size-icon-md" aria-hidden="true" />
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="text-label tabular-nums">
              {lines.length} ჩანაწერი
            </span>
            {span ? (
              <span className="text-caption tabular-nums">{span}</span>
            ) : null}
          </span>
          <IconChevronDown
            className="ml-1 size-icon-sm text-muted-foreground transition-transform group-data-[popup-open]/lines:rotate-180 motion-reduce:transition-none"
            aria-hidden="true"
          />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80 gap-0 p-0">
          <PopoverHeader className="border-b px-4 py-3">
            <PopoverTitle className="text-sm">
              {employeeName}: ჩანაწერები
            </PopoverTitle>
          </PopoverHeader>
          <ul className="app-scrollbar max-h-80 divide-y overflow-y-auto">
            {lines.map((line, index) => (
              <li
                // Lines have no identity of their own; their order is stable for one revision.
                key={index}
                className="flex items-start justify-between gap-3 px-4 py-2.5 text-sm"
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-medium">
                    {monthlyAdjustmentLabels[line.kind]}
                  </span>
                  {line.date ? (
                    <time
                      dateTime={line.date}
                      className="text-xs text-muted-foreground tabular-nums"
                    >
                      {formatGeorgianDate(line.date)}
                    </time>
                  ) : (
                    <Badge variant="orange" className="w-fit">
                      თარიღის გარეშე
                    </Badge>
                  )}
                  {line.reason ? (
                    <span className="text-xs wrap-anywhere text-muted-foreground">
                      {line.reason}
                    </span>
                  ) : null}
                </div>
                <span
                  className={
                    line.kind === 'fine'
                      ? 'shrink-0 font-medium text-badge-red-foreground tabular-nums'
                      : 'shrink-0 font-medium tabular-nums'
                  }
                >
                  {`${line.kind === 'fine' ? '-' : ''}${formatSalary({ amountMinor: line.amountMinor })}`}
                </span>
              </li>
            ))}
          </ul>
        </PopoverContent>
      </Popover>
      {undated > 0 ? (
        <Badge variant="orange">{undated} თარიღის გარეშე</Badge>
      ) : null}
    </div>
  )
}
