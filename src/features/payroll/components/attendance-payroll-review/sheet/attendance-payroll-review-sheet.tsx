import { useRef, useState } from 'react'
import type { RefObject } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { cn } from 'cn'
import { SheetContent } from '#/components/ui/sheet'
import { DraftSheet } from '#/components/common/draft-sheet'
import { employeeAttendancePayrollQuery } from '#/features/payroll/attendance-payroll.queries'
import { monthlyEmployeeQuery } from '#/features/payroll/monthly.queries'
import type { AttendancePayrollPeriod } from '#/features/payroll/attendance-payroll.types'
import { ReviewEntries } from './entries/review-entries'
import { ReviewFilterBar } from './filters/review-filter-bar'
import { ReviewMonthStepper } from './header/review-month-stepper'
import { ReviewSheetHeader } from './header/review-sheet-header'
import { useReviewSheetFilters } from './hooks/use-review-sheet-filters'
import { adjustmentsInScope } from './review-sheet.adjustments'
import { describeSalary } from './review-sheet.summary'
import { buildReviewSheetView } from './review-sheet.view'
import { ReviewSheetError, ReviewSheetLoading } from './review-sheet-status'
import type { ReviewSheetAdjustments } from './summary/adjustments-card'
import { ReviewSummaryStrip } from './summary/review-summary-strip'

/**
 * Side sheet where HR inspects one employee's attendance-based payroll for a
 * month and records review decisions. The parent remounts it per selection
 * (via `key`), so the initial period, week and day only seed local filters.
 * The month itself lives in the page URL: the sheet reports a new month and
 * the page navigates, so the table behind the sheet moves with it. While the
 * next month loads, the previous one stays on screen dimmed, so the month
 * arrows in the calendar card stay where they are for the next press.
 */
export function AttendancePayrollReviewSheet({
  actorId,
  month,
  onMonthChange,
  canReadPayroll,
  canCorrectAttendance = false,
  userId,
  employeeName,
  initialPeriod,
  initialWeek,
  initialDate,
  open,
  onClose,
  finalFocus,
}: {
  actorId: string
  month: string
  onMonthChange: (month: string) => void
  /** Manual bonuses, premiums, compensations and fines need `payroll.read.all`. */
  canReadPayroll: boolean
  /** Shows attendance time correction on day cards; the server decides per session. */
  canCorrectAttendance?: boolean
  userId: string
  employeeName: string
  initialPeriod?: AttendancePayrollPeriod
  initialWeek?: number
  initialDate?: string
  open: boolean
  onClose: () => void
  finalFocus?: RefObject<HTMLButtonElement | null>
}) {
  const popupRef = useRef<HTMLDivElement>(null)
  // True while a decision is saving; the sheet cannot close mid-save.
  const [savingDecision, setSavingDecision] = useState(false)
  const filterControls = useReviewSheetFilters({
    initialPeriod,
    initialWeek,
    initialDate,
  })
  const { filters } = filterControls

  const query = useQuery({
    ...employeeAttendancePayrollQuery(actorId, month, userId),
    enabled: open,
    // The sheet is remounted per employee, so previous data is always this employee's.
    placeholderData: keepPreviousData,
  })
  const detail = query.data?.ok ? query.data.value : null
  // The previous month's data while the requested month loads.
  const stale = query.isPlaceholderData
  // Everything shown is built for the month the data belongs to, never mixed with the next one.
  const viewMonth = detail?.month ?? month
  const { monthWeeks, activeWeek, scope } = buildReviewSheetView(
    viewMonth,
    detail,
    filters,
  )

  // The monthly ledger holds the employee's manual lines; attendance-only reviewers never ask for it.
  const ledgerQuery = useQuery({
    ...monthlyEmployeeQuery(actorId, month, userId, 1),
    enabled: open && canReadPayroll,
  })
  const adjustments: ReviewSheetAdjustments = !canReadPayroll
    ? { status: 'hidden' }
    : ledgerQuery.isPending || stale
      ? { status: 'loading' }
      : !ledgerQuery.data?.ok
        ? {
            status: 'error',
            message:
              ledgerQuery.data?.message ??
              'ბონუსები, პრემიები და ჯარიმები ვერ ჩაიტვირთა.',
          }
        : {
            status: 'ready',
            value: adjustmentsInScope(
              ledgerQuery.data.value.current?.adjustments ?? [],
              {
                month: viewMonth,
                period: filters.period,
                weekDates: activeWeek
                  ? activeWeek.days.flatMap((day) =>
                      day.date ? [day.date] : [],
                    )
                  : null,
                selectedDate: filters.selectedDate,
              },
            ),
          }

  const changeMonth = (next: string) => {
    if (savingDecision || next === month) return
    filterControls.changeMonth()
    // The scroll position stays: the arrows sit in the body, under the reviewer's pointer.
    onMonthChange(next)
  }

  const monthControl = (
    <ReviewMonthStepper
      month={month}
      onChange={changeMonth}
      disabled={savingDecision}
    />
  )

  const salaryDescription =
    detail && scope
      ? describeSalary({
          salary: detail.salary,
          activeKind: scope.activeSalaryKind,
          scopeHasMixedKinds: scope.activeHasMixedSalaryKinds,
          monthHasMixedKinds: detail.hasMixedSalaryKinds,
        })
      : null

  return (
    <DraftSheet
      open={open}
      onOpenChange={(next) => {
        if (!next && !savingDecision) onClose()
      }}
    >
      <SheetContent
        ref={popupRef}
        initialFocus={popupRef}
        finalFocus={finalFocus}
        showCloseButton={false}
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-3xl"
      >
        <ReviewSheetHeader
          // A sheet opened from a link has no row name; it uses the loaded detail's.
          employeeName={employeeName || (detail?.employeeName ?? '')}
          month={month}
          salaryDescription={salaryDescription}
          busy={savingDecision}
          onClose={onClose}
        />

        <div className="app-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {query.isPending ? (
            <ReviewSheetLoading />
          ) : !detail || !scope ? (
            <ReviewSheetError
              message={query.data && !query.data.ok ? query.data.message : null}
              monthControl={monthControl}
            />
          ) : (
            <div className="flex flex-col">
              <ReviewFilterBar
                controls={filterControls}
                monthWeeks={monthWeeks}
                activeWeek={activeWeek}
                status={scope.status}
                statusCounts={scope.statusCounts}
              />
              <ReviewSummaryStrip
                month={viewMonth}
                monthControl={monthControl}
                stale={stale}
                monthWeeks={monthWeeks}
                scope={scope}
                activeWeek={activeWeek}
                period={filters.period}
                selectedDate={filters.selectedDate}
                hasSalary={detail.salary !== null}
                rates={detail.rates}
                adjustments={adjustments}
                onToggleDate={filterControls.toggleDate}
                onClearDate={filterControls.clearDate}
              />
              <div
                inert={stale}
                aria-busy={stale}
                className={cn('transition-opacity', stale && 'opacity-50')}
              >
                <ReviewEntries
                  detail={detail}
                  scope={scope}
                  target={{ actorId, month: viewMonth, userId }}
                  onResetFilters={filterControls.resetFilters}
                  onShowAll={() => filterControls.setStatus('all')}
                  busy={savingDecision}
                  onPendingChange={setSavingDecision}
                  canCorrectAttendance={canCorrectAttendance}
                />
              </div>
            </div>
          )}
        </div>
      </SheetContent>
    </DraftSheet>
  )
}
