import { useMemo } from 'react'
import { useRowTapGuard } from '#/hooks/use-row-tap-guard'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import { IconArrowUp, IconArrowsSort } from '@tabler/icons-react'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { formatJobDate } from '../jobs.presentation'
import { formatJobDay } from '../jobs.dates'
import { JobStatusBadge } from './job-status-badge'
import { JobKindBadge } from './job-kind-badge'
import { JobOverdueBadge } from './job-overdue-badge'
import { Badge } from '#/components/ui/badge'
import type { JobSearch, JobSummary } from '../jobs.types'

const features = tableFeatures({})
const helper = createColumnHelper<typeof features, JobSummary>()
export function JobsList({
  items,
  search,
}: {
  items: Array<JobSummary>
  search: JobSearch
}) {
  const navigate = useNavigate()
  const tapGuard = useRowTapGuard()
  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('title', {
          header: () => (
            <Link
              to="/jobs"
              search={{ ...search, sort: 'title', page: 1 }}
              className="inline-flex items-center gap-2 text-primary underline-offset-4 hover:underline"
            >
              სამუშაო
              {search.sort === 'title' ? (
                <IconArrowUp
                  className="size-icon-sm md:size-icon-md"
                  aria-hidden="true"
                />
              ) : null}
            </Link>
          ),
          cell: ({ row }) => (
            <Link
              to="/jobs"
              search={{ ...search, pin: row.original.id }}
              aria-current={search.pin === row.original.id ? 'true' : undefined}
              className="block max-w-80 min-w-40 rounded font-medium break-words outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              {row.original.title}
              {row.original.isUnread ? (
                <Badge variant="red-vivid" className="ml-2">
                  ახალი
                </Badge>
              ) : null}
              <span className="text-caption mt-0.5 block font-normal">
                {row.original.address || 'მისამართი არ არის მითითებული'}
              </span>
            </Link>
          ),
        }),
        helper.accessor('kind', {
          header: 'ტიპი',
          cell: ({ row }) => <JobKindBadge kind={row.original.kind} />,
        }),
        helper.accessor('status', {
          header: 'სტატუსი',
          cell: ({ row }) => <JobStatusBadge status={row.original.status} />,
        }),
        helper.accessor('assigneeName', {
          header: 'პასუხისმგებელი',
          cell: ({ row }) => row.original.assigneeName ?? 'თავისუფალია',
        }),
        helper.accessor('assignedEmployeeCount', {
          header: 'შემსრულებლები',
          cell: ({ row }) =>
            row.original.assignedEmployeeCount
              ? `${row.original.assignedEmployeeCount} თანამშრომელი`
              : 'არ არის დამატებული',
        }),
        helper.accessor('deadline', {
          header: () => (
            <Link
              to="/jobs"
              search={{
                ...search,
                sort:
                  search.sort === 'deadline_asc'
                    ? 'deadline_desc'
                    : 'deadline_asc',
                page: 1,
              }}
              className="inline-flex items-center gap-2 text-primary underline-offset-4 hover:underline"
            >
              ჩაბარების ვადა
              <IconArrowsSort
                className="size-icon-sm md:size-icon-md"
                aria-hidden="true"
              />
            </Link>
          ),
          cell: ({ row }) =>
            row.original.deadline ? (
              <div className="flex flex-wrap items-center gap-2">
                <time
                  dateTime={row.original.deadline}
                  className="whitespace-nowrap tabular-nums"
                >
                  {formatJobDay(row.original.deadline)}
                </time>
                {row.original.isOverdue ? <JobOverdueBadge /> : null}
              </div>
            ) : (
              'არ არის მითითებული'
            ),
        }),
        helper.accessor('createdAt', {
          header: () => (
            <Link
              to="/jobs"
              search={{
                ...search,
                sort: search.sort === 'newest' ? 'oldest' : 'newest',
                page: 1,
              }}
              className="inline-flex items-center gap-2 text-primary underline-offset-4 hover:underline"
            >
              დამატების თარიღი
              <IconArrowsSort
                className="size-icon-sm md:size-icon-md"
                aria-hidden="true"
              />
            </Link>
          ),
          cell: ({ row }) => (
            <span className="whitespace-nowrap">
              {formatJobDate(row.original.createdAt)}
            </span>
          ),
        }),
      ]),
    [search],
  )
  const table = useTable({
    features,
    columns,
    data: items,
    getRowId: (row) => row.id,
  })
  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
      <Table>
        <TableHeader className="bg-muted/40">
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => (
                <TableHead
                  key={header.id}
                  className="h-10 px-3 text-xs md:h-12 md:px-4 md:text-sm"
                  aria-sort={
                    header.column.id === 'title' && search.sort === 'title'
                      ? 'ascending'
                      : header.column.id === 'deadline' &&
                          (search.sort === 'deadline_asc' ||
                            search.sort === 'deadline_desc')
                        ? search.sort === 'deadline_asc'
                          ? 'ascending'
                          : 'descending'
                        : header.column.id === 'createdAt' &&
                            (search.sort === 'newest' ||
                              search.sort === 'oldest')
                          ? search.sort === 'oldest'
                            ? 'ascending'
                            : 'descending'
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
              className="cursor-pointer focus-within:bg-muted/50"
              data-state={
                search.pin === row.original.id ? 'selected' : undefined
              }
              aria-selected={search.pin === row.original.id}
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
                  to: '/jobs',
                  search: { ...search, pin: row.original.id },
                })
              }}
            >
              {row.getAllCells().map((cell) => (
                <TableCell
                  key={cell.id}
                  className="px-3 py-2.5 text-xs md:px-4 md:py-3.5 md:text-sm"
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
