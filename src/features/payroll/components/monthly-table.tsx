import { useMemo } from 'react'
import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import { IconDots, IconEdit, IconTrash } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import {
  Table,
  TableHeader,
  TableHead,
  TableRow,
  TableBody,
  TableCell,
  TableCaption,
} from '#/components/ui/table'
import { formatSalary } from '../salary.presentation'
import type { MonthlyDirectoryRow } from '../monthly.types'
import { monthlyAdjustmentColumns } from '../monthly.rules'
import { MonthlyAdjustmentLines } from './monthly-adjustment-lines'

const features = tableFeatures({}),
  helper = createColumnHelper<typeof features, MonthlyDirectoryRow>()

/** Bonuses, premiums, compensations and fines per employee for one month, with each dated line. */
export function MonthlyTable({
  records,
  onOpen,
  adjustmentActions,
}: {
  records: MonthlyDirectoryRow[]
  onOpen: (entry: MonthlyDirectoryRow, trigger?: HTMLButtonElement) => void
  adjustmentActions?: {
    actorId: string
    onRemove: (entry: MonthlyDirectoryRow) => void
  }
}) {
  const columns = useMemo(
    () =>
      helper.columns([
        helper.display({
          id: 'employee',
          header: 'თანამშრომელი',
          cell: ({ row: { original: r } }) => (
            <div className="flex min-w-40 flex-col items-start gap-1 whitespace-normal">
              <Button
                variant="link"
                className="h-auto justify-start p-0 whitespace-normal text-left"
                aria-haspopup="dialog"
                onClick={(event) => onOpen(r, event.currentTarget)}
              >
                {r.employeeName}
              </Button>
              {r.status === 'finalized' ? (
                <Badge variant="green">დასრულებული</Badge>
              ) : null}
            </div>
          ),
        }),
        helper.display({
          id: 'lines',
          header: 'ჩანაწერები',
          cell: ({ row: { original } }) => (
            <MonthlyAdjustmentLines
              employeeName={original.employeeName}
              lines={original.adjustments ?? []}
            />
          ),
        }),
        ...monthlyAdjustmentColumns.map(([key, label]) =>
          helper.accessor(key, {
            header: label,
            cell: ({ getValue }) => {
              const amount = getValue() ?? 0
              return (
                <span
                  className={
                    amount === 0
                      ? 'text-muted-foreground tabular-nums'
                      : key === 'fineMinor'
                        ? 'font-medium text-badge-red-foreground tabular-nums'
                        : 'tabular-nums'
                  }
                >
                  {formatSalary({ amountMinor: amount })}
                </span>
              )
            },
          }),
        ),
        helper.accessor(
          (row) =>
            (row.bonusMinor ?? 0) +
            (row.premiumMinor ?? 0) +
            (row.compensationMinor ?? 0) -
            (row.fineMinor ?? 0),
          {
            id: 'adjustmentTotal',
            header: 'ჯამი',
            cell: ({ getValue }) => (
              <strong
                className={
                  getValue() < 0
                    ? 'text-badge-red-foreground tabular-nums'
                    : 'tabular-nums'
                }
              >
                {formatSalary({ amountMinor: getValue() })}
              </strong>
            ),
          },
        ),
        ...(adjustmentActions
          ? [
              helper.display({
                id: 'actions',
                header: () => <span className="sr-only">მოქმედებები</span>,
                cell: ({ row: { original: record } }) =>
                  record.status === 'draft' &&
                  record.userId !== adjustmentActions.actorId ? (
                    <div className="flex justify-end">
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`${record.employeeName}: მოქმედებები`}
                            />
                          }
                        >
                          <IconDots aria-hidden="true" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="end"
                          className="w-max whitespace-nowrap"
                        >
                          <DropdownMenuItem onClick={() => onOpen(record)}>
                            <IconEdit aria-hidden="true" />
                            რედაქტირება
                          </DropdownMenuItem>
                          {!record.paidAdjustments ? (
                            <DropdownMenuItem
                              variant="destructive"
                              onClick={() => adjustmentActions.onRemove(record)}
                            >
                              <IconTrash aria-hidden="true" />
                              ჩანაწერების ამოღება
                            </DropdownMenuItem>
                          ) : null}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  ) : null,
              }),
            ]
          : []),
      ]),
    [onOpen, adjustmentActions],
  )
  const table = useTable({
    features,
    columns,
    data: records,
    getRowId: (record) => record.userId,
  })
  return (
    <Table
      tabIndex={0}
      className="focus-visible:ring-2 focus-visible:ring-ring"
    >
      <TableCaption className="sr-only">
        თანამშრომლების ბონუსები, პრემიები და ჯარიმები არჩეული თვისთვის
      </TableCaption>
      <TableHeader className="bg-muted/40">
        {table.getHeaderGroups().map((group) => (
          <TableRow key={group.id}>
            {group.headers.map((header) => (
              <TableHead
                scope="col"
                key={header.id}
                className="h-10 px-3 text-xs whitespace-nowrap md:h-11 md:px-4 md:text-sm"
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
                className="px-3 py-2.5 align-top text-xs md:px-4 md:py-3.5 md:text-sm"
              >
                <table.FlexRender cell={cell} />
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
