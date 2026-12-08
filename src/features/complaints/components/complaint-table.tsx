import { useMemo } from 'react'
import { useRowTapGuard } from '#/hooks/use-row-tap-guard'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableCell,
  TableRow,
} from '#/components/ui/table'
import { Badge } from '#/components/ui/badge'
import { Avatar, AvatarFallback, AvatarImage } from '#/components/ui/avatar'
import type { ComplaintItem } from '../complaints.queries'
import type { ComplaintSearch } from '../complaints.schemas'
import {
  complaintCategoryLabels,
  complaintDate,
  complaintStatusLabels,
  complaintStatusVariants,
} from '../complaints.presentation'
import { ComplaintUnreadDot, ComplaintUnreadLabel } from './complaint-unread'

const features = tableFeatures({})
const helper = createColumnHelper<typeof features, ComplaintItem>()
export function ComplaintTable({
  items,
  review,
  search,
}: {
  items: Array<ComplaintItem>
  review: boolean
  search: ComplaintSearch
}) {
  const navigate = useNavigate()
  const tapGuard = useRowTapGuard()
  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('requesterName', {
          header: 'თანამშრომელი',
          cell: (info) => (
            <div className="flex items-center gap-2.5">
              <Avatar aria-hidden="true" className="size-7 shrink-0 md:size-8">
                {info.row.original.requesterImage ? (
                  <AvatarImage src={info.row.original.requesterImage} alt="" />
                ) : null}
                <AvatarFallback className="text-xs">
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
                  <ComplaintUnreadDot kind={info.row.original.unread} />
                ) : null}
              </Avatar>
              {info.row.original.unread ? (
                <ComplaintUnreadLabel kind={info.row.original.unread} />
              ) : null}
              <span className="font-medium whitespace-nowrap">
                {info.getValue()}
              </span>
            </div>
          ),
        }),
        helper.accessor('title', {
          header: 'თემა',
          cell: (info) => (
            <Link
              to={review ? '/manage/complaints' : '/complaints'}
              search={{
                ...search,
                complaintId: info.row.original.id,
                activityPage: 1,
              }}
              className="block max-w-sm rounded-sm font-medium text-primary break-words underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              {info.getValue()}
            </Link>
          ),
        }),
        helper.accessor('status', {
          header: 'სტატუსი',
          cell: (info) => (
            <Badge variant={complaintStatusVariants[info.getValue()]}>
              {complaintStatusLabels[info.getValue()]}
            </Badge>
          ),
        }),
        helper.accessor('category', {
          header: 'კატეგორია',
          cell: (info) => (
            <span className="text-muted-foreground whitespace-nowrap">
              {complaintCategoryLabels[info.getValue()]}
            </span>
          ),
        }),
        ...(review
          ? [
              helper.accessor('assigneeName', {
                header: 'პასუხისმგებელი',
                cell: (info) =>
                  info.getValue() ?? (
                    <span className="text-muted-foreground">
                      ჯერ არ არის მინიჭებული
                    </span>
                  ),
              }),
              helper.accessor('visibility', {
                header: 'ხილვადობა',
                cell: (info) =>
                  info.getValue() === 'hr_only' ? (
                    <Badge variant="outline">კონფიდენციალური</Badge>
                  ) : (
                    <span className="text-muted-foreground">ჩვეულებრივი</span>
                  ),
              }),
            ]
          : []),
        helper.accessor('createdAt', {
          header: 'რეგისტრაცია',
          cell: (info) => (
            <span className="text-muted-foreground whitespace-nowrap tabular-nums">
              {complaintDate(info.getValue())}
            </span>
          ),
        }),
      ]),
    [review, search],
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
                className="h-10 px-3 text-xs whitespace-nowrap last:text-right md:h-11 md:px-4 md:text-sm"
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
            className="cursor-pointer transition-colors focus-within:bg-muted/50"
            {...tapGuard.rowPointerProps}
            onClick={(event) => {
              if (
                event.defaultPrevented ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey ||
                window.getSelection()?.toString() ||
                (event.target instanceof Element &&
                  event.target.closest(
                    'a, button, input, textarea, select, [role="button"], [role="link"], [contenteditable="true"]',
                  )) ||
                tapGuard.isScrollGesture()
              )
                return
              void navigate({
                to: review ? '/manage/complaints' : '/complaints',
                search: {
                  ...search,
                  complaintId: row.original.id,
                  activityPage: 1,
                },
              })
            }}
          >
            {row.getAllCells().map((cell) => (
              <TableCell
                key={cell.id}
                className="px-3 py-2.5 text-xs last:text-right md:px-4 md:py-3.5 md:text-sm"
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
