import { CloseSickLeaveDialog } from './close-sick-leave-dialog'
import { useMemo } from 'react'
import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import { Badge } from '#/components/ui/badge'
import {
  Avatar,
  AvatarBadge,
  AvatarFallback,
  AvatarImage,
} from '#/components/ui/avatar'
import { Button } from '#/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import type { LeaveItem } from '../leave.types'
import { CancelApprovedLeaveDialog } from './cancel-approved-leave-dialog'
import { CancelLeaveDialog } from './cancel-leave-dialog'
import { CorrectLeaveDialog } from './correct-leave-dialog'
import { LeaveKindBadge } from './leave-kind-badge'
import {
  formatLeaveDate,
  formatLeaveEndDate,
  statusLabels,
  statusVariants,
} from '../leave.presentation'
import { cn } from '#/lib/utils'

const features = tableFeatures({})
const helper = createColumnHelper<typeof features, LeaveItem>()
export function LeaveTable({
  items,
  actorId,
  review,
  onReview,
}: {
  items: Array<LeaveItem>
  actorId: string
  review: boolean
  onReview: (item: LeaveItem) => void
}) {
  const columns = useMemo(
    () =>
      helper.columns([
        ...(review
          ? [
              helper.accessor('name', {
                header: 'თანამშრომელი',
                cell: (info) => (
                  <div className="flex items-center gap-3">
                    <Avatar aria-hidden="true">
                      {info.row.original.image ? (
                        <AvatarImage src={info.row.original.image} alt="" />
                      ) : null}
                      <AvatarFallback>
                        {info
                          .getValue()
                          .trim()
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((part) => part.slice(0, 1))
                          .join('')
                          .toLocaleUpperCase('ka')}
                      </AvatarFallback>
                      {info.row.original.unread ? (
                        <AvatarBadge
                          data-slot="leave-unread-dot"
                          className="top-0 right-0 bottom-auto bg-destructive ring-card"
                        />
                      ) : null}
                    </Avatar>
                    <span className="font-medium">
                      {info.row.original.unread ? (
                        <span className="sr-only">განსახილველი:</span>
                      ) : null}
                      {info.getValue()}
                    </span>
                  </div>
                ),
              }),
            ]
          : []),
        helper.accessor('kind', {
          header: 'ტიპი',
          cell: (info) => (
            <LeaveKindBadge kind={info.getValue()}>
              {!review && info.row.original.unread ? (
                <>
                  <span
                    aria-hidden="true"
                    data-slot="own-leave-unread-dot"
                    className="absolute -top-1 -right-1 size-2.5 rounded-full bg-destructive ring-2 ring-card"
                  />
                  <span className="sr-only">, ახალი განახლება</span>
                </>
              ) : null}
            </LeaveKindBadge>
          ),
        }),
        helper.accessor('startDate', {
          header: 'დაწყება',
          cell: (info) => (
            <span className="whitespace-nowrap tabular-nums">
              {formatLeaveDate(info.getValue())}
            </span>
          ),
        }),
        helper.accessor('endDate', {
          header: 'დასრულება',
          cell: (info) => (
            <span className="whitespace-nowrap tabular-nums">
              {info.row.original.leaveTime
                ? `${info.row.original.leaveTime}-დან`
                : formatLeaveEndDate(info.getValue())}
            </span>
          ),
        }),
        helper.accessor('status', {
          header: 'სტატუსი',
          cell: (info) => (
            <Badge variant={statusVariants[info.getValue()]}>
              {statusLabels[info.getValue()]}
            </Badge>
          ),
        }),
        helper.accessor('note', {
          header: 'კომენტარი',
          cell: (info) => (
            <p className="max-w-sm whitespace-pre-wrap break-words">
              {info.getValue() || '-'}
            </p>
          ),
        }),
        helper.display({
          id: 'review',
          header: 'განხილვა',
          cell: ({ row }) => (
            <div className="flex flex-col gap-1">
              <p className="max-w-sm whitespace-pre-wrap break-words">
                {row.original.status === 'cancelled'
                  ? // Only a request cancelled after its approval names who did it.
                    row.original.reviewerName
                    ? `დამტკიცების შემდეგ გაუქმდა${row.original.reviewReason ? `: ${row.original.reviewReason}` : ''}`
                    : 'გაუქმებულია თანამშრომლის მიერ'
                  : row.original.reviewReason ||
                    (row.original.status === 'pending' &&
                    !row.original.reviewerName
                      ? 'ჯერ არ განხილულა'
                      : 'აღწერა არ არის')}
              </p>
              {row.original.reviewerName ? (
                <span className="text-xs text-muted-foreground">
                  {row.original.reviewerName}
                </span>
              ) : null}
            </div>
          ),
        }),
        helper.display({
          id: 'actions',
          header: 'მოქმედება',
          cell: ({ row }) => (
            <div className="flex flex-wrap items-center justify-end gap-control-gap">
              {review && row.original.status === 'pending' ? (
                row.original.requesterId === actorId ? (
                  <span className="text-caption md:text-sm">
                    საკუთარი მოთხოვნა
                  </span>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    depth="raised"
                    onClick={() => onReview(row.original)}
                  >
                    განხილვა
                  </Button>
                )
              ) : null}
              {!review &&
              row.original.status === 'pending' &&
              row.original.canCancel &&
              row.original.requesterId === actorId ? (
                <CancelLeaveDialog item={row.original} />
              ) : null}
              {review && row.original.canCorrect ? (
                <CorrectLeaveDialog item={row.original} />
              ) : null}
              {review &&
              row.original.status === 'approved' &&
              row.original.canCancel ? (
                <CancelApprovedLeaveDialog item={row.original} />
              ) : null}
              {row.original.kind === 'sick_leave' &&
              row.original.endDate === null &&
              ['pending', 'approved'].includes(row.original.status) &&
              (review || row.original.requesterId === actorId) ? (
                <CloseSickLeaveDialog item={row.original} />
              ) : null}
            </div>
          ),
        }),
      ]),
    [review, actorId, onReview],
  )
  const table = useTable({
    features,
    columns,
    data: items,
    getRowId: (row) => row.id,
  })
  return (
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
                  'px-3 py-2.5 text-xs md:px-4 md:py-3.5 md:text-sm',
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
  )
}
