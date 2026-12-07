import { useRef, useState } from 'react'
import type { RefObject } from 'react'
import { useQuery } from '@tanstack/react-query'
import { SheetContent } from '#/components/ui/sheet'
import { DraftSheet } from '#/components/common/draft-sheet'
import { employeeAttendancePayrollQuery } from '#/features/payroll/attendance-payroll.queries'
import type { AttendancePayrollPeriod } from '#/features/payroll/attendance-payroll.types'
import { ReviewEntries } from './entries/review-entries'
import { ReviewFilterBar } from './filters/review-filter-bar'
import { ReviewSheetHeader } from './header/review-sheet-header'
import { useReviewSheetFilters } from './hooks/use-review-sheet-filters'
import { describeSalary } from './review-sheet.summary'
import { buildReviewSheetView } from './review-sheet.view'
import { ReviewSheetError, ReviewSheetLoading } from './review-sheet-status'
import { ReviewSummaryStrip } from './summary/review-summary-strip'

/**
 * Side sheet where HR inspects one employee's attendance-based payroll for a
 * month and records review decisions. The parent remounts it per selection
 * (via `key`), so the initial period, week and day only seed local filters.
 */
export function AttendancePayrollReviewSheet({
  actorId,
  month,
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
  })
  const detail = query.data?.ok ? query.data.value : null
  const { monthWeeks, activeWeek, scope } = buildReviewSheetView(
    month,
    detail,
    filters,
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
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl"
      >
        <ReviewSheetHeader
          employeeName={employeeName}
          month={month}
          salaryDescription={salaryDescription}
          progress={scope?.sliced ?? null}
          closeDisabled={savingDecision}
          onClose={onClose}
        />

        <div className="app-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {query.isPending ? (
            <ReviewSheetLoading />
          ) : !detail || !scope ? (
            <ReviewSheetError
              message={query.data && !query.data.ok ? query.data.message : null}
            />
          ) : (
            <div className="flex flex-col">
              <ReviewSummaryStrip
                scope={scope}
                activeWeek={activeWeek}
                period={filters.period}
                selectedDate={filters.selectedDate}
                hasSalary={detail.salary !== null}
                rates={detail.rates}
                onToggleDate={filterControls.toggleDate}
                onClearDate={filterControls.clearDate}
              />
              <ReviewFilterBar
                controls={filterControls}
                monthWeeks={monthWeeks}
                activeWeek={activeWeek}
                statusCounts={scope.statusCounts}
              />
              <ReviewEntries
                detail={detail}
                scope={scope}
                target={{ actorId, month, userId }}
                onResetFilters={filterControls.resetFilters}
                onPendingChange={setSavingDecision}
              />
            </div>
          )}
        </div>
      </SheetContent>
    </DraftSheet>
  )
}
