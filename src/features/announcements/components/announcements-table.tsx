import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import { useMemo } from 'react'
import { useRowTapGuard } from '#/hooks/use-row-tap-guard'
import { IconArrowsSort } from '@tabler/icons-react'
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
import { formatAnnouncementDate } from '../announcements.format'
import type { AnnouncementListItem } from '../announcements.types'
import {
  AnnouncementDeliveryCell,
  AnnouncementRowActions,
} from './announcement-table-cells'
import { cn } from '#/lib/utils'

const features = tableFeatures({})
const helper = createColumnHelper<typeof features, AnnouncementListItem>()
export function AnnouncementsTable({
  items,
  sort,
  onSort,
  onOpen,
  onPrefetch,
  showDelivery = false,
  showAuthor = false,
  showStatus = true,
  showContent = false,
  onDelete,
  deletingIds = [],
  onRemind,
  remindingIds = [],
  onEdit,
}: {
  items: Array<AnnouncementListItem>
  sort: 'newest' | 'oldest'
  onSort: () => void
  onOpen: (id: string) => void
  onPrefetch?: (id: string) => void
  showDelivery?: boolean
  showAuthor?: boolean
  showStatus?: boolean
  showContent?: boolean
  /** Shown only to announcement managers; removes the announcement for every user after confirmation. */
  onDelete?: (item: AnnouncementListItem) => void
  deletingIds?: Array<string>
  /** Shown to managers on login modals and unexpired banners; shows them again to every recipient. */
  onRemind?: (item: AnnouncementListItem) => void
  remindingIds?: Array<string>
  /** Shown to managers; opens the edit panel for the announcement's text and banner settings. */
  onEdit?: (item: AnnouncementListItem) => void
}) {
  const tapGuard = useRowTapGuard()
  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('title', {
          header: 'განცხადება',
          cell: ({ row }) => (
            <Button
              variant="link"
              className="h-auto max-w-full justify-start px-0 py-0.5 text-start text-xs font-medium whitespace-normal wrap-anywhere md:text-sm"
              onMouseEnter={() => onPrefetch?.(row.original.id)}
              onFocus={() => onPrefetch?.(row.original.id)}
              onClick={() => onOpen(row.original.id)}
            >
              {row.original.title}
            </Button>
          ),
        }),
        ...(showContent
          ? [
              helper.accessor('body', {
                header: 'შინაარსი',
                cell: ({ row }) => (
                  <span className="block w-56 truncate text-muted-foreground lg:w-96">
                    {row.original.body}
                  </span>
                ),
              }),
            ]
          : []),
        ...(showAuthor
          ? [
              helper.accessor('authorName', {
                header: 'ავტორი',
                cell: ({ row }) => (
                  <span className="whitespace-normal wrap-anywhere">
                    {row.original.authorName}
                  </span>
                ),
              }),
            ]
          : []),
        helper.accessor('publishedAt', {
          header: () => (
            <Button
              variant="link"
              size="sm"
              className="h-auto gap-1 px-0 text-xs font-medium text-foreground hover:text-foreground md:text-sm"
              onClick={onSort}
            >
              გამოქვეყნდა
              <IconArrowsSort
                data-icon="inline-end"
                className="size-icon-sm text-muted-foreground"
                aria-hidden="true"
              />
            </Button>
          ),
          cell: ({ row }) => (
            <span className="whitespace-nowrap tabular-nums">
              {formatAnnouncementDate(row.original.publishedAt)}
            </span>
          ),
        }),
        ...(showDelivery
          ? [
              helper.accessor('showOnLogin', {
                header: 'ტიპი',
                cell: ({ row }) => (
                  <AnnouncementDeliveryCell item={row.original} />
                ),
              }),
            ]
          : []),
        ...(showStatus
          ? [
              helper.accessor('readAt', {
                header: 'სტატუსი',
                cell: ({ row }) => (
                  <Badge variant={row.original.readAt ? 'secondary' : 'green'}>
                    {row.original.readAt ? 'წაკითხული' : 'წაუკითხავი'}
                  </Badge>
                ),
              }),
            ]
          : []),
        ...(onDelete
          ? [
              helper.display({
                id: 'actions',
                header: () => <span className="sr-only">მოქმედებები</span>,
                cell: ({ row }) => (
                  <AnnouncementRowActions
                    item={row.original}
                    deleting={deletingIds.includes(row.original.id)}
                    reminding={remindingIds.includes(row.original.id)}
                    onDelete={onDelete}
                    onRemind={onRemind}
                    onEdit={onEdit}
                  />
                ),
              }),
            ]
          : []),
      ]),
    [
      onOpen,
      onPrefetch,
      onSort,
      showDelivery,
      showAuthor,
      showStatus,
      showContent,
      onDelete,
      deletingIds,
      onRemind,
      remindingIds,
      onEdit,
    ],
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
                  header.column.id === 'readAt' && 'text-right',
                  header.column.id === 'actions' && 'w-32',
                )}
                aria-sort={
                  header.column.id === 'publishedAt'
                    ? sort === 'newest'
                      ? 'descending'
                      : 'ascending'
                    : undefined
                }
              >
                <table.FlexRender header={header} />
              </TableHead>
            ))}
          </TableRow>
        ))}
      </TableHeader>
      <TableBody>
        {table.getRowModel().rows.map((row) => (
          <TableRow
            key={row.id}
            className="cursor-pointer"
            onMouseEnter={() => onPrefetch?.(row.original.id)}
            {...tapGuard.rowPointerProps}
            onClick={(event) => {
              if (
                event.defaultPrevented ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey ||
                window.getSelection()?.toString() ||
                (event.target instanceof Element &&
                  event.target.closest('button, a, input, select, textarea')) ||
                tapGuard.isScrollGesture()
              ) {
                return
              }
              onOpen(row.original.id)
            }}
          >
            {row.getAllCells().map((cell) => (
              <TableCell
                key={cell.id}
                className={cn(
                  'px-3 py-2.5 text-xs md:px-4 md:py-3.5 md:text-sm',
                  cell.column.id === 'readAt' && 'text-right',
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
