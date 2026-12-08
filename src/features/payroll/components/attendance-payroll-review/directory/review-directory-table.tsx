import { Link } from '@tanstack/react-router'
import { useTable } from '@tanstack/react-table'
import { cn } from 'cn'
import { useRowTapGuard } from '#/hooks/use-row-tap-guard'
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyTitle,
} from '#/components/ui/empty'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { DataPagination } from '#/components/common/data-pagination'
import type { CalendarWeek } from '#/features/payroll/attendance-payroll.calendar'
import type { AttendancePayrollReviewSearch } from '#/features/payroll/attendance-payroll.schemas'
import type {
  AttendancePayrollPeriod,
  AttendancePayrollReviewDirectory,
} from '#/features/payroll/attendance-payroll.types'
import { buildReviewColumns } from './columns/review-columns'
import { describeEmptyDirectory } from './review-directory.rules'
import { reviewTableFeatures } from './columns/review-columns.types'
import type { OpenEmployeeSheet } from './columns/review-columns.types'

/** Rows open the sheet unless the click landed on a control inside the row. */
function isInteractiveTarget(target: EventTarget): boolean {
  return target instanceof Element && target.closest('button,a,input') !== null
}

export function ReviewDirectoryTable({
  directory,
  search,
  activeWeek,
  period,
  hasActiveFilters,
  isSliceLoading,
  resultsId,
  onOpenEmployee,
}: {
  directory: AttendancePayrollReviewDirectory
  search: AttendancePayrollReviewSearch
  activeWeek: CalendarWeek | null
  period: AttendancePayrollPeriod
  hasActiveFilters: boolean
  isSliceLoading: boolean
  resultsId: string
  onOpenEmployee: OpenEmployeeSheet
}) {
  const tapGuard = useRowTapGuard()
  const table = useTable({
    features: reviewTableFeatures,
    data: directory.records,
    columns: buildReviewColumns({
      rows: directory.records,
      activeWeek,
      period,
      rates: directory.rates,
      onOpen: onOpenEmployee,
    }),
    getRowId: (record) => record.userId,
  })
  // The weekly view has nine columns, so it uses tighter, uniform padding.
  const cellPadding = activeWeek
    ? 'px-2 py-2.5 text-xs md:text-sm'
    : 'px-2 py-2.5 text-xs first:pl-3.5 last:pr-3.5 2xl:px-3.5 md:text-sm'

  return (
    <div
      id={resultsId}
      aria-busy={isSliceLoading}
      className="flex flex-col gap-group-gap"
    >
      <div
        className={cn(
          'min-w-0 overflow-hidden rounded-2xl border bg-card shadow-card transition-opacity',
          isSliceLoading && 'opacity-70',
        )}
      >
        {directory.records.length > 0 ? (
          <Table>
            <TableHeader className="bg-muted/40">
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => (
                    <TableHead
                      scope="col"
                      key={header.id}
                      className={cn('h-auto', cellPadding)}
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
                  className="cursor-pointer transition-colors focus-within:bg-muted/50"
                  {...tapGuard.rowPointerProps}
                  onClick={(event) => {
                    if (
                      !isInteractiveTarget(event.target) &&
                      !tapGuard.isScrollGesture()
                    ) {
                      onOpenEmployee(row.original)
                    }
                  }}
                >
                  {row.getAllCells().map((cell) => (
                    <TableCell
                      key={cell.id}
                      className={cn(cellPadding, !activeWeek && 'md:py-3.5')}
                    >
                      <table.FlexRender cell={cell} />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <div className="p-3.5 md:p-5">
            <Empty className="rounded-xl border border-dashed bg-muted/20 py-10">
              <EmptyHeader>
                <EmptyTitle>
                  {describeEmptyDirectory({
                    onlyFlagged: search.onlyFlagged,
                    query: search.q,
                    hasWeek: activeWeek !== null,
                    period,
                  })}
                </EmptyTitle>
                {hasActiveFilters ? (
                  <EmptyContent>შეცვალეთ ფილტრის პირობები.</EmptyContent>
                ) : null}
              </EmptyHeader>
            </Empty>
          </div>
        )}
        <div className="border-t px-3.5 py-3 md:px-5">
          <DataPagination
            page={search.page}
            total={directory.total}
            pageSize={directory.pageSize}
            renderLink={(page) => (
              <Link
                to="/manage/payroll/review"
                search={{ ...search, page }}
                resetScroll={false}
              />
            )}
          />
        </div>
      </div>
    </div>
  )
}
