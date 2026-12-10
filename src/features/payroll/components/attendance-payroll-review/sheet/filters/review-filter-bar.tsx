import { IconRotate } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import type { CalendarWeek } from '#/features/payroll/attendance-payroll.calendar'
import type { ReviewSheetFilterControls } from '../hooks/use-review-sheet-filters'
import type { ReviewSheetStatusCounts } from '../review-sheet.filters'
import { CategorySelect } from './category-select'
import { ReviewScopeSelect } from './review-scope-select'
import { StatusFilterPills } from './status-filter-pills'

/**
 * Toolbar above the day cards: review status first, then the part of the month and the kind of
 * entry. It sticks to the top of the sheet from `sm` up; on phones it scrolls away so the
 * cards keep the little height there is.
 */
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
      role="group"
      aria-label="ჩანაწერების ფილტრები"
      className="z-10 flex flex-col gap-2 border-b bg-background/95 px-4 py-3 backdrop-blur-xs sm:sticky sm:top-0 sm:px-6"
    >
      <StatusFilterPills
        value={filters.status}
        counts={statusCounts}
        onChange={controls.setStatus}
      />
      <div className="flex items-center gap-1.5">
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-1.5 sm:flex sm:flex-none">
          <ReviewScopeSelect
            period={filters.period}
            activeWeek={activeWeek}
            monthWeeks={monthWeeks}
            onSelectPeriod={controls.selectPeriod}
            onSelectWeek={controls.selectWeek}
          />
          <CategorySelect
            value={filters.category}
            onChange={controls.setCategory}
          />
        </div>
        {controls.hasActiveFilters ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-9 shrink-0 rounded-full px-2.5 text-muted-foreground sm:ml-auto sm:h-8"
            aria-label="ფილტრების გასუფთავება"
            onClick={controls.resetFilters}
          >
            <IconRotate data-icon="inline-start" aria-hidden="true" />
            <span className="hidden sm:inline">გასუფთავება</span>
          </Button>
        ) : null}
      </div>
    </div>
  )
}
