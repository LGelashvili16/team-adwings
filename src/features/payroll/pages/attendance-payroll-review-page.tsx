import { useId } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { IconAlertCircle } from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Skeleton } from '#/components/ui/skeleton'
import { PayrollPageHeader } from '../components/payroll-page-header'
import { AttendancePayrollRulesPopover } from '../components/attendance-payroll-rules-popover'
import { AttendancePayrollReviewSheet } from '../components/attendance-payroll-review/sheet/attendance-payroll-review-sheet'
import { ReviewDirectoryFilters } from '../components/attendance-payroll-review/directory/review-directory-filters'
import { ReviewDirectoryTable } from '../components/attendance-payroll-review/directory/review-directory-table'
import { ReviewFilterPanel } from '../components/attendance-payroll-review/directory/review-filter-panel'
import { useReviewDirectorySearch } from '../components/attendance-payroll-review/directory/hooks/use-review-directory-search'
import { useReviewSheetSelection } from '../components/attendance-payroll-review/directory/hooks/use-review-sheet-selection'
import { attendancePayrollReviewQuery } from '../attendance-payroll.queries'
import { getMonthCalendarWeeks } from '../attendance-payroll.calendar'

const route = getRouteApi('/_authenticated/manage/payroll/review')

/** HR workspace listing employees' attendance-based payroll for a month, period or week. */
export function AttendancePayrollReviewPage() {
  const { actor } = route.useRouteContext()
  const resultsId = useId()
  const controls = useReviewDirectorySearch()
  const { search } = controls

  const query = useQuery(attendancePayrollReviewQuery(actor.id, search))
  const directory = query.data?.ok ? query.data.value : null
  // Until a new slice arrives, keep describing the results that are on screen.
  const month = directory?.month ?? search.month
  const period = directory?.period ?? search.period
  const weekNumber = directory?.week ?? search.week ?? null
  const isSliceLoading = query.isFetching && query.isPlaceholderData

  const monthWeeks = month ? getMonthCalendarWeeks(month) : []
  const activeWeek =
    weekNumber !== null
      ? (monthWeeks.find((week) => week.weekNumber === weekNumber) ?? null)
      : null

  const sheet = useReviewSheetSelection(directory, search.week)

  return (
    <div className="flex min-w-0 flex-col gap-section-gap">
      <PayrollPageHeader
        actor={actor}
        active="review"
        month={month}
        title="დასწრებით გამოთვლები"
      />
      <div className="flex min-w-0 flex-col gap-group-gap">
        <form
          aria-label="დასწრებით გამოთვლების ფილტრები"
          className="flex min-w-0 flex-col gap-control-gap md:-m-1 md:flex-row md:flex-wrap md:items-center md:p-1"
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            controls.commitQuery()
          }}
        >
          <ReviewFilterPanel
            activeFilterCount={controls.activeFilterCount}
            month={month}
          >
            <ReviewDirectoryFilters
              controls={controls}
              month={month}
              period={period}
              monthWeeks={monthWeeks}
              activeWeek={activeWeek}
              isSliceLoading={isSliceLoading}
              resultsId={resultsId}
            />
          </ReviewFilterPanel>
          <AttendancePayrollRulesPopover rates={directory?.rates ?? null} />
        </form>

        {query.isPending ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="დასწრებით გამოთვლები იტვირთება"
          >
            <Skeleton className="h-80 rounded-2xl" aria-hidden="true" />
          </div>
        ) : !directory ? (
          <Alert variant="destructive">
            <IconAlertCircle aria-hidden="true" />
            <AlertDescription>
              {query.data && !query.data.ok
                ? query.data.message
                : 'გამოთვლები ვერ ჩაიტვირთა. განაახლეთ გვერდი.'}
            </AlertDescription>
          </Alert>
        ) : (
          <ReviewDirectoryTable
            directory={directory}
            search={search}
            activeWeek={activeWeek}
            period={period}
            hasActiveFilters={controls.hasActiveFilters}
            isSliceLoading={isSliceLoading}
            resultsId={resultsId}
            onOpenEmployee={sheet.openEmployee}
          />
        )}
      </div>

      {sheet.selection ? (
        <AttendancePayrollReviewSheet
          key={sheet.selection.key}
          actorId={actor.id}
          month={sheet.selection.month}
          userId={sheet.selection.userId}
          employeeName={sheet.selection.employeeName}
          initialPeriod={sheet.selection.initialPeriod}
          initialWeek={sheet.selection.initialWeek}
          initialDate={sheet.selection.initialDate}
          open={sheet.open}
          onClose={sheet.close}
          finalFocus={sheet.triggerRef}
        />
      ) : null}
    </div>
  )
}
