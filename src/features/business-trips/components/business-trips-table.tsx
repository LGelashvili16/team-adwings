import { Fragment, useMemo } from 'react'
import { Link } from '@tanstack/react-router'
import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import {
  IconArrowRight,
  IconChevronRight,
  IconMapPin,
  IconUsers,
} from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { useListLinkState } from '#/hooks/use-list-return'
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
  const listState = useListLinkState()
  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('title', {
          header: 'მივლინება',
          cell: (info) => (
            <div className="flex min-w-48 flex-col gap-1">
              {/* The link's overlay covers the whole row, so a click anywhere opens the trip while
                  keyboard, screen reader and new-tab use keep one real link. */}
              <Link
                to="/manage/business-trips/$tripId"
                params={{ tripId: info.row.original.id }}
                state={listState}
                className="font-medium text-foreground! hover:underline focus-visible:outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
              >
                {info.getValue()}
              </Link>
              <span className="flex items-start gap-1 text-caption">
                <IconMapPin
                  className="mt-0.5 size-icon-xs shrink-0"
                  aria-hidden="true"
                />
                <span className="flex min-w-0 flex-wrap items-center gap-x-1">
                  {info.row.original.stopLabels.map((label, index) => (
                    <Fragment key={index}>
                      {index > 0 ? (
                        <>
                          <IconArrowRight
                            className="size-icon-xs shrink-0"
                            aria-hidden="true"
                          />
                          <span className="sr-only">-</span>
                        </>
                      ) : null}
                      <span>{label}</span>
                    </Fragment>
                  ))}
                </span>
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
          cell: () => (
            <IconChevronRight
              className="ml-auto size-4 text-muted-foreground"
              aria-hidden="true"
            />
          ),
        }),
      ]),
    [listState],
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
            <TableRow
              key={row.id}
              className="relative cursor-pointer transition-colors"
            >
              {row.getAllCells().map((cell) => (
                <TableCell
                  key={cell.id}
                  className={cn(
                    'px-3 py-3 text-body md:px-4',
                    cell.column.id === 'actions' && 'w-10 text-right',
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
