import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import { useEffect, useMemo, useState } from 'react'
import { IconCalendarDollar, IconReceipt } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#/components/ui/empty'
import { Skeleton } from '#/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { formatGeorgianMonth } from '#/lib/date-format'
import { formatSalary, salaryBasisLabels } from '../salary.presentation'
import type { ReactNode } from 'react'
import type { SalaryStatement } from '../salary.types'
import { PaymentBreakdown } from './payment-breakdown'

const components = [
  { key: 'baseMinor', label: 'საბაზო ხელფასი' },
  { key: 'bonusMinor', label: 'ბონუსები' },
  { key: 'premiumMinor', label: 'პრემიები' },
  { key: 'compensationMinor', label: 'კომპენსაციები' },
  { key: 'fineMinor', label: 'ჯარიმები' },
] as const
type AmountKey = (typeof components)[number]['key']

function StatementAmount({
  field,
  amount,
}: {
  field: AmountKey
  amount: number
}) {
  return (
    <span
      className={
        field === 'fineMinor' && amount > 0
          ? 'whitespace-nowrap text-destructive tabular-nums'
          : 'whitespace-nowrap tabular-nums'
      }
    >
      {field === 'fineMinor' && amount > 0 ? '−' : ''}
      {formatSalary({ amountMinor: amount })}
    </span>
  )
}

function StatementTotal({ statement }: { statement: SalaryStatement }) {
  return (
    <div className="flex flex-col gap-0.5">
      <strong className="text-sm font-semibold tracking-tight whitespace-nowrap tabular-nums md:text-base">
        {formatSalary({ amountMinor: statement.totalMinor })}
      </strong>
      {statement.amountBasis === 'gross' ? (
        <span className="text-caption">{salaryBasisLabels.gross}</span>
      ) : null}
    </div>
  )
}

const features = tableFeatures({})
const column = createColumnHelper<typeof features, SalaryStatement>()
const statementColumns = (recentAfter: number) =>
  column.columns([
    column.accessor('month', {
      header: 'თვე',
      cell: ({ getValue }) => (
        <time className="font-medium" dateTime={getValue()}>
          {formatGeorgianMonth(getValue())}
        </time>
      ),
    }),
    ...components.map(({ key, label }) =>
      column.accessor(key, {
        header: label,
        cell: ({ getValue }) => (
          <StatementAmount field={key} amount={getValue()} />
        ),
      }),
    ),
    column.display({
      id: 'total',
      header: 'ჯამი',
      cell: ({ row }) => <StatementTotal statement={row.original} />,
    }),
    column.display({
      id: 'payments',
      header: 'გადახდები',
      cell: ({ row }) =>
        row.original.payments?.length ? (
          <PaymentBreakdown
            payments={row.original.payments}
            recentAfter={recentAfter}
          />
        ) : (
          <Badge variant="secondary">არქივი</Badge>
        ),
    }),
  ])
const getRowId = (record: SalaryStatement) => record.month

export function SalaryStatements({
  records,
  filter,
  pagination,
  loading,
  filtered,
}: {
  records: SalaryStatement[]
  filter: ReactNode
  pagination?: ReactNode
  loading: boolean
  filtered: boolean
}) {
  const [recentAfter, setRecentAfter] = useState(0)
  let nextExpiry = Infinity
  for (const record of records) {
    for (const payment of record.payments ?? []) {
      const expires = payment.recentUntil ?? 0
      if (expires > recentAfter) nextExpiry = Math.min(nextExpiry, expires)
    }
  }
  useEffect(() => {
    if (!Number.isFinite(nextExpiry)) return
    // Expire server-provided indicators even when the page stays open offline.
    const timer = window.setTimeout(
      () => setRecentAfter(Math.max(nextExpiry, Date.now())),
      Math.max(0, nextExpiry - Date.now()),
    )
    return () => window.clearTimeout(timer)
  }, [nextExpiry])
  const columns = useMemo(() => statementColumns(recentAfter), [recentAfter])
  const table = useTable({ features, columns, data: records, getRowId })
  return (
    <Card className="@container gap-0 overflow-hidden rounded-2xl py-0">
      <CardHeader className="gap-group-gap border-b p-3.5 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-group-gap">
          <CardTitle className="text-card-title flex items-center gap-control-gap">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground md:size-9 md:rounded-xl">
              <IconCalendarDollar
                className="size-icon-md md:size-icon-lg"
                aria-hidden="true"
              />
            </span>
            <h2>გაცემული ხელფასები</h2>
          </CardTitle>
          {filter}
        </div>
      </CardHeader>
      <CardContent className="px-0">
        {loading ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="უწყისები იტვირთება"
            className="p-3.5 md:p-5"
          >
            <Skeleton className="h-36 rounded-xl" aria-hidden="true" />
          </div>
        ) : records.length ? (
          <>
            <ul className="divide-y @3xl:hidden">
              {records.map((record) => (
                <li
                  key={record.month}
                  className="flex flex-col gap-group-gap p-3.5 md:p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-control-gap">
                    <time
                      dateTime={record.month}
                      className="text-card-title font-semibold"
                    >
                      {formatGeorgianMonth(record.month)}
                    </time>
                    {record.payments?.length ? null : (
                      <Badge variant="secondary">არქივი</Badge>
                    )}
                  </div>
                  <dl className="grid grid-cols-2 gap-control-gap">
                    {components.map(({ key, label }) => (
                      <div
                        key={key}
                        className="flex min-w-0 flex-col gap-1 rounded-xl border border-border/60 bg-muted/20 px-3 py-2"
                      >
                        <dt className="text-caption">{label}</dt>
                        <dd className="text-xs font-medium md:text-sm">
                          <StatementAmount field={key} amount={record[key]} />
                        </dd>
                      </div>
                    ))}
                    <div className="col-span-2 flex flex-wrap items-center justify-between gap-control-gap rounded-xl border border-border/70 bg-muted/35 px-3.5 py-2.5">
                      <dt className="text-label">ჯამი</dt>
                      <dd className="text-right">
                        <StatementTotal statement={record} />
                      </dd>
                    </div>
                  </dl>
                  {record.payments?.length ? (
                    <PaymentBreakdown
                      payments={record.payments}
                      recentAfter={recentAfter}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
            <div className="hidden @3xl:block">
              <Table>
                <TableCaption className="sr-only">
                  სახელფასო გადახდების ისტორია
                </TableCaption>
                <TableHeader className="bg-muted/40">
                  {table.getHeaderGroups().map((group) => (
                    <TableRow key={group.id}>
                      {group.headers.map((header) => (
                        <TableHead
                          key={header.id}
                          scope="col"
                          className="h-10 px-3 text-xs whitespace-normal md:h-11 md:px-4 md:text-sm"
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
                          className="px-3 py-2.5 align-top text-xs whitespace-normal md:px-4 md:py-3.5 md:text-sm"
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
          <div className="p-3.5 md:p-5">
            <Empty className="rounded-xl border border-dashed bg-muted/20 px-4 py-10 md:py-10">
              <EmptyHeader>
                <EmptyMedia className="flex size-11 items-center justify-center rounded-xl bg-muted/80 text-muted-foreground ring-1 ring-inset ring-border/70">
                  <IconReceipt className="size-icon-lg" aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle className="text-card-title">
                  {filtered
                    ? 'ამ თვეში გაცემული თანხები არ არის'
                    : 'გაცემული თანხები ჯერ არ არის'}
                </EmptyTitle>
                <p className="text-caption max-w-sm">
                  {filtered
                    ? 'სცადეთ სხვა თვის არჩევა ან თვის ფილტრის გასუფთავება.'
                    : 'ყოველთვიური სახელფასო უწყისები აქ გამოჩნდება გაცემის შემდეგ.'}
                </p>
              </EmptyHeader>
            </Empty>
          </div>
        )}
        {pagination ? (
          <div className="border-t px-3.5 py-3 md:px-5">{pagination}</div>
        ) : null}
      </CardContent>
    </Card>
  )
}
