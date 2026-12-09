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
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { DataPagination } from '#/components/common/data-pagination'
import type { LivePayrollSearch } from '#/features/payroll/live-payroll.schemas'
import type { LivePayrollDirectory } from '#/features/payroll/live-payroll.types'
import { buildLivePayrollColumns } from './columns/live-payroll-columns'
import { describeEmptyLivePayroll } from './live-payroll-table.rules'
import { livePayrollTableFeatures } from './columns/live-payroll-columns.types'
import type { OpenEmployeeSheet } from './columns/live-payroll-columns.types'
import type { StartDateAction } from '#/features/payroll/hooks/use-start-date-editor'
import type { SalaryTermsAction } from '#/features/payroll/hooks/use-salary-terms-editor'

/** Rows open the sheet unless the click landed on a control inside the row. */
function isInteractiveTarget(target: EventTarget): boolean {
  return target instanceof Element && target.closest('button,a,input') !== null
}

/** Live salaries: one row per employee with salary, manual lines and total for the period. */
export function LivePayrollTable({
  directory,
  search,
  hasActiveFilters,
  isSliceLoading,
  resultsId,
  onOpenEmployee,
  startDate,
  salaryTerms,
}: {
  directory: LivePayrollDirectory
  search: LivePayrollSearch
  hasActiveFilters: boolean
  isSliceLoading: boolean
  resultsId: string
  onOpenEmployee: OpenEmployeeSheet
  startDate: StartDateAction
  salaryTerms: SalaryTermsAction
}) {
  const tapGuard = useRowTapGuard()
  const table = useTable({
    features: livePayrollTableFeatures,
    data: directory.records,
    columns: buildLivePayrollColumns({
      rows: directory.records,
      period: directory.period,
      details: search.details,
      inProgress: directory.inProgress,
      canReadPayroll: directory.canReadPayroll,
      rates: directory.rates,
      onOpen: onOpenEmployee,
      startDate,
      salaryTerms,
    }),
    getRowId: (record) => record.userId,
  })
  const cellPadding =
    'px-2 py-2.5 text-xs first:pl-3.5 last:pr-3.5 2xl:px-3.5 md:text-sm'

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
            <TableCaption className="sr-only">
              თანამშრომლების ხელფასები არჩეული პერიოდისთვის
            </TableCaption>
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
                      className={cn(cellPadding, 'align-top md:py-3.5')}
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
                  {describeEmptyLivePayroll({
                    onlyFlagged: search.onlyFlagged,
                    query: search.q,
                    period: directory.period,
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
                to="/manage/payroll/monthly"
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
