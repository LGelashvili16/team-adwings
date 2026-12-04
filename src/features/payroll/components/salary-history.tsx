import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import { useMemo } from 'react'
import { IconHistory } from '@tabler/icons-react'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '#/components/ui/accordion'
import { Badge } from '#/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableCaption,
} from '#/components/ui/table'
import { Empty, EmptyHeader, EmptyTitle } from '#/components/ui/empty'
import { formatGeorgianDate, formatGeorgianDateTime } from '#/lib/date-format'
import { cn } from '#/lib/utils'
import {
  formatSalary,
  salaryBasisLabels,
  salaryKindLabels,
} from '../salary.presentation'
import type { SalaryHistoryEntry } from '../salary.types'
import type { ReactNode } from 'react'

const features = tableFeatures({})
const helper = createColumnHelper<typeof features, SalaryHistoryEntry>()

function HistoryRate({ entry }: { entry: SalaryHistoryEntry }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs font-semibold tabular-nums md:text-sm">
        {formatSalary(entry)} {entry.kind === 'hourly' ? '/ საათში' : '/ თვეში'}
      </span>
      <span className="text-caption">
        {salaryKindLabels[entry.kind]} · {salaryBasisLabels[entry.amountBasis]}
      </span>
    </div>
  )
}

function HistoryAudit({
  entry,
  timezone,
}: {
  entry: SalaryHistoryEntry
  timezone: string
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <time
        className="text-caption tabular-nums"
        dateTime={entry.recordedAt}
      >
        {formatGeorgianDateTime(entry.recordedAt, timezone)}
      </time>
      {entry.audit ? (
        <>
          <span className="text-xs font-medium md:text-sm">
            {entry.audit.actorName}
          </span>
          <p className="text-caption max-w-prose whitespace-pre-wrap">
            {entry.audit.reason}
          </p>
        </>
      ) : null}
    </div>
  )
}
export function SalaryHistory({
  history,
  timezone,
  pagination,
  heading = 'ხელფასის ისტორია',
  disclosure,
}: {
  history: SalaryHistoryEntry[]
  timezone: string
  pagination?: ReactNode
  heading?: string
  disclosure?: { open: boolean; onOpenChange: (open: boolean) => void }
}) {
  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('effectiveFrom', {
          header: 'ამოქმედება',
          cell: ({ row }) => (
            <div className="flex flex-col gap-1">
              <time
                className="font-medium tabular-nums"
                dateTime={row.original.effectiveFrom}
              >
                {formatGeorgianDate(row.original.effectiveFrom)}
              </time>
              <span className="text-xs text-muted-foreground">
                ვერსია {row.original.version}
              </span>
            </div>
          ),
        }),
        helper.display({
          id: 'salary',
          header: 'ხელფასი',
          cell: ({ row }) => <HistoryRate entry={row.original} />,
        }),
        helper.display({
          id: 'recorded',
          header: 'ჩანაწერი',
          cell: ({ row }) => (
            <HistoryAudit entry={row.original} timezone={timezone} />
          ),
        }),
      ]),
    [timezone],
  )
  const table = useTable({
    features,
    columns,
    data: history,
    getRowId: (row) => String(row.version),
  })
  const icon = (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground md:size-9 md:rounded-xl">
      <IconHistory
        className="size-icon-md md:size-icon-lg"
        aria-hidden="true"
      />
    </span>
  )
  const content = (
    <CardContent className="px-0">
      {history.length ? (
        <>
          <ul className="divide-y border-t sm:hidden">
            {history.map((entry) => (
              <li
                key={entry.version}
                className="flex flex-col gap-control-gap p-3.5 wrap-anywhere"
              >
                <div className="flex flex-wrap items-center justify-between gap-control-gap">
                  <time
                    className="text-caption tabular-nums"
                    dateTime={entry.effectiveFrom}
                  >
                    {formatGeorgianDate(entry.effectiveFrom)} თარიღიდან
                  </time>
                  <Badge variant="outline">ვერსია {entry.version}</Badge>
                </div>
                <HistoryRate entry={entry} />
                <div className="rounded-xl border border-border/60 bg-muted/25 p-3">
                  <HistoryAudit entry={entry} timezone={timezone} />
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden sm:block">
            <Table
              tabIndex={0}
              className="table-fixed outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <TableCaption className="sr-only">
                ხელფასის შეთანხმებების ვერსიები, უახლესი ჩანაწერი პირველად
              </TableCaption>
              <colgroup>
                <col className="w-[26%]" />
                <col className="w-[32%]" />
                <col className="w-[42%]" />
              </colgroup>
              <TableHeader className="border-t bg-muted/40">
                {table.getHeaderGroups().map((group) => (
                  <TableRow key={group.id}>
                    {group.headers.map((header) => (
                      <TableHead
                        key={header.id}
                        scope="col"
                        className="h-10 px-3 text-xs whitespace-normal md:h-11 md:px-5 md:text-sm"
                      >
                        <table.FlexRender header={header} />
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.map((row) => (
                  <TableRow key={row.id}>
                    {row.getAllCells().map((cell) => (
                      <TableCell
                        key={cell.id}
                        className="px-3 py-2.5 align-top text-xs wrap-anywhere whitespace-normal md:px-5 md:py-3.5 md:text-sm"
                      >
                        <table.FlexRender cell={cell} />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      ) : (
        <div className="border-t p-3.5 md:p-5">
          <Empty className="rounded-xl border border-dashed bg-muted/20 py-8 md:py-8">
            <EmptyHeader>
              <EmptyTitle className="text-card-title">
                ჩანაწერები არ არის
              </EmptyTitle>
            </EmptyHeader>
          </Empty>
        </div>
      )}
      {pagination ? (
        <div className="border-t px-3.5 py-3 md:px-5">{pagination}</div>
      ) : null}
    </CardContent>
  )

  return (
    <Card
      className={cn(
        'gap-0 overflow-hidden rounded-2xl py-0 [--card-spacing:--spacing(4)] md:[--card-spacing:--spacing(5)]',
      )}
    >
      {disclosure ? (
        <Accordion
          value={disclosure.open ? ['history'] : []}
          onValueChange={(values) =>
            disclosure.onOpenChange(values.includes('history'))
          }
        >
          <AccordionItem value="history">
            <AccordionTrigger className="text-card-title items-center rounded-2xl px-(--card-spacing) py-3.5 hover:bg-muted/35 hover:no-underline focus-visible:ring-inset md:py-4">
              <span className="flex min-w-0 items-center gap-control-gap pr-3">
                {icon}
                {heading}
                {history.length > 0 ? (
                  <Badge variant="secondary" className="tabular-nums">
                    {history.length}
                  </Badge>
                ) : null}
              </span>
            </AccordionTrigger>
            <AccordionContent className="pb-0 [&_a]:no-underline">
              {content}
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      ) : (
        <>
          <CardHeader className="p-3.5 md:p-5">
            <CardTitle className="text-card-title flex items-center gap-control-gap">
              {icon}
              <h2>{heading}</h2>
            </CardTitle>
          </CardHeader>
          {content}
        </>
      )}
    </Card>
  )
}
