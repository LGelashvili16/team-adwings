import { IconRotate } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import type { CalendarWeek } from '#/features/payroll/attendance-payroll.calendar'
import type { ReviewSheetFilterControls } from '../hooks/use-review-sheet-filters'
import type { ReviewSheetStatusCounts } from '../review-sheet.filters'
import { CalendarWeekSelect } from '../../shared/calendar-week-select'
import { CategorySelect } from './category-select'
import { PayrollPeriodTabs } from '../../shared/payroll-period-tabs'
import { REVIEW_SHEET_PILL_SELECT_CLASS } from './review-filter-styles'
import { StatusFilterPills } from './status-filter-pills'

/** Sticky bar above the entries: status pills on the first row, scope and category on the second. */
export function ReviewFilterBar({
  controls,
  monthWeeks,
  activeWeek,
  statusCounts,
}: {
  controls: ReviewSheetFilterControls
  monthWeeks: readonly CalendarWeek[]
  activeWeek: CalendarWeek | null
  statusCounts: ReviewSheetStatusCounts
}) {
  const { filters } = controls

  return (
    <div
      aria-label="ჩანაწერების ფილტრები"
      className="sticky top-0 z-10 flex flex-col gap-2.5 border-b bg-background/95 px-4 py-3 backdrop-blur-xs sm:px-6"
    >
      <StatusFilterPills
        value={filters.status}
        counts={statusCounts}
        onChange={controls.setStatus}
      />
      <div className="flex flex-wrap items-center gap-2">
        <PayrollPeriodTabs
          className="shrink-0"
          listClassName="gap-0.5 group-data-horizontal/tabs:h-8"
          triggerClassName="px-2 text-xs tabular-nums"
          ariaLabel="ჩანაწერების პერიოდი"
          value={activeWeek ? null : filters.period}
          reselectable={activeWeek !== null}
          onSelect={controls.selectPeriod}
        />
        <CalendarWeekSelect
          weeks={monthWeeks}
          activeWeek={activeWeek}
          onSelect={controls.selectWeek}
          ariaLabel="ჩანაწერების კვირა"
          triggerClassName={REVIEW_SHEET_PILL_SELECT_CLASS}
        />
        <CategorySelect
          value={filters.category}
          onChange={controls.setCategory}
        />
        {controls.hasActiveFilters ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 rounded-full px-2.5 text-xs text-muted-foreground"
            onClick={controls.resetFilters}
          >
            <IconRotate data-icon="inline-start" aria-hidden="true" />
            გასუფთავება
          </Button>
        ) : null}
      </div>
    </div>
  )
}
