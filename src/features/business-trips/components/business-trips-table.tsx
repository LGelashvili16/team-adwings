import { useMemo } from 'react'
import { Link } from '@tanstack/react-router'
import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import { IconChevronRight, IconMapPin, IconUsers } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { cn } from '#/lib/utils'
import {
  businessTripStatusLabels,
  businessTripStatusVariants,
  formatTripDates,
  formatTripMoney,
} from '../business-trips.presentation'
import type { BusinessTripListItem } from '../business-trips.types'

const features = tableFeatures({})
const helper = createColumnHelper<typeof features, BusinessTripListItem>()

export function BusinessTripsTable({
  items,
}: {
  items: BusinessTripListItem[]
}) {
  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('title', {
          header: 'მივლინება',
          cell: (info) => (
            <div className="flex min-w-48 flex-col gap-1">
              <span className="font-medium text-foreground">
                {info.getValue()}
              </span>
              <span className="flex items-start gap-1 text-caption">
                <IconMapPin
                  className="mt-0.5 size-icon-xs shrink-0"
                  aria-hidden="true"
                />
                {info.row.original.stopLabels.join(' → ')}
              </span>
            </div>
          ),
        }),
        helper.display({
          id: 'dates',
          header: 'თარიღები',
          cell: ({ row }) => (
            <span className="whitespace-nowrap tabular-nums">
              {formatTripDates(row.original.startDate, row.original.endDate)}
            </span>
          ),
        }),
        helper.accessor('memberCount', {
          header: 'თანამშრომლები',
          cell: (info) => (
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <IconUsers
                className="size-icon-sm text-muted-foreground"
                aria-hidden="true"
              />
              {info.getValue()}
            </span>
          ),
        }),
        helper.accessor('dailyAllowanceMinor', {
          header: 'დღიური',
          cell: (info) => (
            <span className="whitespace-nowrap tabular-nums">
              {formatTripMoney(info.getValue())}
            </span>
          ),
        }),
        helper.accessor('status', {
          header: 'სტატუსი',
          cell: (info) => (
            <Badge variant={businessTripStatusVariants[info.getValue()]}>
              {businessTripStatusLabels[info.getValue()]}
            </Badge>
          ),
        }),
        helper.display({
          id: 'actions',
          header: () => <span className="sr-only">მოქმედებები</span>,
          cell: ({ row }) => (
            <Button
              size="sm"
              variant="outline"
              depth="raised"
              nativeButton={false}
              render={
                <Link
                  to="/manage/business-trips/$tripId"
                  params={{ tripId: row.original.id }}
                />
              }
            >
              გახსნა
              <IconChevronRight data-icon="inline-end" aria-hidden="true" />
            </Button>
          ),
        }),
      ]),
    [],
  )
  const table = useTable({
    features,
    columns,
    data: items,
    getRowId: (row) => row.id,
  })
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader className="bg-muted/40">
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => (
                <TableHead
                  key={header.id}
                  className={cn(
                    'h-10 px-3 text-xs md:h-11 md:px-4 md:text-sm',
                    header.column.id === 'actions' && 'text-right',
                  )}
                >
                  {header.isPlaceholder ? null : (
                    <table.FlexRender header={header} />
                  )}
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
                  className={cn(
                    'px-3 py-3 text-body md:px-4',
                    cell.column.id === 'actions' && 'text-right',
                  )}
                >
                  <table.FlexRender cell={cell} />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
