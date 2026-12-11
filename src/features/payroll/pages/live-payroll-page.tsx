import { useId } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { IconAlertCircle } from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Skeleton } from '#/components/ui/skeleton'
import { PayrollPageHeader } from '../components/payroll-page-header'
import { AttendancePayrollRulesPopover } from '../components/attendance-payroll-rules-popover'
import { AttendancePayrollReviewSheet } from '../components/attendance-payroll-review/sheet/attendance-payroll-review-sheet'
import { LivePayrollFilters } from '../components/live-payroll/live-payroll-filters'
import { LivePayrollFilterPanel } from '../components/live-payroll/live-payroll-filter-panel'
import { LivePayrollTable } from '../components/live-payroll/live-payroll-table'
import { LivePayrollExportMenu } from '../components/live-payroll/live-payroll-export-menu'
import { useLivePayrollSearch } from '../components/live-payroll/hooks/use-live-payroll-search'
import { usePayrollSheetSelection } from '../components/live-payroll/hooks/use-payroll-sheet-selection'
import { livePayrollQuery } from '../attendance-payroll.queries'
import { useStartDateEditor } from '../hooks/use-start-date-editor'
import { useSalaryTermsEditor } from '../hooks/use-salary-terms-editor'
import { hasPermission } from '#/lib/authorization/permissions'

const route = getRouteApi('/_authenticated/manage/payroll/monthly')

/**
 * Live salaries for the selected month or half: attendance-based pay, dated bonuses, premiums
 * and fines, and the total. Rows open the employee's day-by-day sheet, where reviewers decide
 * attendance-based proposals.
 */
export function LivePayrollPage() {
  const { actor } = route.useRouteContext()
  const resultsId = useId()
  const controls = useLivePayrollSearch()
  const { search } = controls

  const query = useQuery(
    livePayrollQuery(actor.id, {
      month: search.month,
      period: search.period,
      q: search.q,
      onlyFlagged: search.onlyFlagged,
      page: search.page,
    }),
  )
  const directory = query.data?.ok ? query.data.value : null
  // Until a new slice arrives, keep describing the results that are on screen.
  const month = directory?.month ?? search.month
  const period = directory?.period ?? search.period
  const isSliceLoading = query.isFetching && query.isPlaceholderData
  // A link (for example from an attendance GPS chip) can open one employee's sheet on a day.
  // The permission is a display hint only; the server checks every read and decision.
  const linkedMonth = search.month ?? search.date?.slice(0, 7)
  const sheet = usePayrollSheetSelection(
    directory,
    search.employee && linkedMonth
      ? {
          month: linkedMonth,
          userId: search.employee,
          date: search.date?.startsWith(linkedMonth) ? search.date : undefined,
          canReadPayroll: hasPermission(actor, 'payroll.read.all'),
        }
      : null,
  )
  const closeSheet = () => {
    sheet.close()
    // Drop the link so refresh or Back does not reopen a sheet the user closed.
    if (search.employee || search.date) controls.clearLinkedSheet()
  }
  const startDate = useStartDateEditor(actor)
  const salaryTerms = useSalaryTermsEditor(actor)

  return (
    <div className="flex min-w-0 flex-col gap-section-gap">
      <PayrollPageHeader
        actor={actor}
        active="monthly"
        month={month}
        title="თვის ხელფასები"
      />
      <div className="flex min-w-0 flex-col gap-group-gap">
        <form
          aria-label="ხელფასების ფილტრები"
          className="flex min-w-0 flex-col gap-control-gap md:-m-1 md:flex-row md:flex-wrap md:items-center md:p-1"
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            controls.commitQuery()
          }}
        >
          <LivePayrollFilterPanel
            activeFilterCount={controls.activeFilterCount}
            month={month}
          >
            <LivePayrollFilters
              controls={controls}
              month={month}
              period={period}
              isSliceLoading={isSliceLoading}
              resultsId={resultsId}
            />
          </LivePayrollFilterPanel>
          <AttendancePayrollRulesPopover rates={directory?.rates ?? null} />
          {/* Files include bonuses, premiums and fines, so attendance-only reviewers get none.
              The export routes check the permission again. */}
          {hasPermission(actor, 'payroll.read.all') && month ? (
            <LivePayrollExportMenu
              month={month}
              period={period}
              q={search.q}
              onlyFlagged={search.onlyFlagged}
              disabled={!directory || isSliceLoading}
            />
          ) : null}
        </form>

        {query.isPending ? (
          <div role="status" aria-busy="true" aria-label="ხელფასები იტვირთება">
            <Skeleton className="h-80 rounded-2xl" aria-hidden="true" />
          </div>
        ) : !directory ? (
          <Alert variant="destructive">
            <IconAlertCircle aria-hidden="true" />
            <AlertDescription>
              {query.data && !query.data.ok
                ? query.data.message
                : 'ხელფასები ვერ ჩაიტვირთა. განაახლეთ გვერდი.'}
            </AlertDescription>
          </Alert>
        ) : (
          <LivePayrollTable
            directory={directory}
            search={search}
            hasActiveFilters={controls.hasActiveFilters}
            isSliceLoading={isSliceLoading}
            resultsId={resultsId}
            onOpenEmployee={sheet.openEmployee}
            startDate={startDate}
            salaryTerms={salaryTerms}
          />
        )}
      </div>

      {sheet.selection ? (
        <AttendancePayrollReviewSheet
          key={sheet.selection.key}
          actorId={actor.id}
          // The sheet's month picker moves the page to that month, so the table behind it and
          // the sheet always describe the same month and the choice survives refresh and Back.
          month={search.month ?? sheet.selection.month}
          onMonthChange={controls.selectMonth}
          canReadPayroll={sheet.selection.canReadPayroll}
          // Company correctors and assigned reviewers can fix times; the server checks each session.
          canCorrectAttendance={
            hasPermission(actor, 'attendance.correct.all') ||
            hasPermission(actor, 'attendance.review.team')
          }
          userId={sheet.selection.userId}
          employeeName={sheet.selection.employeeName}
          initialPeriod={sheet.selection.initialPeriod}
          initialDate={sheet.selection.initialDate}
          open={sheet.open}
          onClose={closeSheet}
          finalFocus={sheet.triggerRef}
        />
      ) : null}
      {startDate.editor}
      {salaryTerms.editor}
    </div>
  )
}
