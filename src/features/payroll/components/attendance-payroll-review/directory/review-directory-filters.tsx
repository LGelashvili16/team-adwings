import { IconRotate, IconSearch } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { Field, FieldLabel } from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#/components/ui/input-group'
import { Label } from '#/components/ui/label'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import { Switch } from '#/components/ui/switch'
import { PILL_FILTER_SELECT_CLASS } from '#/components/common/filter-reset-button'
import type { CalendarWeek } from '#/features/payroll/attendance-payroll.calendar'
import type { AttendancePayrollPeriod } from '#/features/payroll/attendance-payroll.types'
import { PayrollMonthControl } from '../../payroll-month-control'
import { CalendarWeekSelect } from '../shared/calendar-week-select'
import { PayrollPeriodIcon } from '../shared/payroll-period-icon'
import { PayrollPeriodTabs } from '../shared/payroll-period-tabs'
import type { ReviewDirectorySearchControls } from './hooks/use-review-directory-search'

/** Placeholder matching the month and week pills until the month is known. */
function FilterPillSkeleton() {
  return (
    <Skeleton
      className="h-control-md w-full rounded-full md:w-36"
      aria-hidden="true"
    />
  )
}

/**
 * Search, month, period, week and "only flagged" controls. Rendered inline on
 * desktop and inside the mobile filter accordion.
 */
export function ReviewDirectoryFilters({
  controls,
  month,
  period,
  monthWeeks,
  activeWeek,
  isSliceLoading,
  resultsId,
}: {
  controls: ReviewDirectorySearchControls
  /** Month shown by the loaded results, or the requested month while loading. */
  month: string | undefined
  period: AttendancePayrollPeriod
  monthWeeks: readonly CalendarWeek[]
  activeWeek: CalendarWeek | null
  /** True while a different period or week loads over the previous results. */
  isSliceLoading: boolean
  resultsId: string
}) {
  const { search } = controls

  return (
    <>
      <Field className="min-w-0 md:w-56 md:min-w-44">
        <FieldLabel htmlFor="review-search" className="sr-only">
          თანამშრომლის ძიება
        </FieldLabel>
        <InputGroup className="h-control-md rounded-full px-1">
          <InputGroupAddon>
            <IconSearch
              className="size-icon-sm md:size-icon-md"
              aria-hidden="true"
            />
          </InputGroupAddon>
          <InputGroupInput
            id="review-search"
            type="search"
            className="h-full"
            placeholder="თანამშრომლის ძიება"
            maxLength={100}
            value={controls.queryDraft}
            onChange={(event) => controls.setQueryDraft(event.target.value)}
          />
        </InputGroup>
      </Field>

      {month ? (
        <PayrollMonthControl month={month} onChange={controls.selectMonth} />
      ) : (
        <FilterPillSkeleton />
      )}

      <PayrollPeriodTabs
        className="w-full shrink-0 md:w-auto"
        listClassName="w-full gap-0.5 group-data-horizontal/tabs:h-control-md md:w-max"
        triggerClassName="px-2.5 text-xs tabular-nums"
        ariaLabel="სახელფასო პერიოდი"
        idPrefix={resultsId}
        controlsId={resultsId}
        value={activeWeek ? null : period}
        reselectable={(value) =>
          activeWeek !== null || (isSliceLoading && value === period)
        }
        onSelect={controls.selectPeriod}
        renderIcon={(value) =>
          // The requested period shows a spinner while its results load.
          isSliceLoading && !search.week && value === search.period ? (
            <Spinner className="size-3.5" aria-hidden="true" />
          ) : (
            <PayrollPeriodIcon period={value} />
          )
        }
      />

      {month ? (
        <Field className="md:w-max md:shrink-0">
          <FieldLabel htmlFor="review-week-filter" className="sr-only">
            კვირის ფილტრი
          </FieldLabel>
          <CalendarWeekSelect
            id="review-week-filter"
            ariaLabel="კვირის ფილტრი"
            weeks={monthWeeks}
            activeWeek={activeWeek}
            onSelect={controls.selectWeek}
            triggerClassName={PILL_FILTER_SELECT_CLASS}
            iconClassName="size-icon-sm shrink-0 text-muted-foreground md:size-icon-md"
          />
        </Field>
      ) : (
        <FilterPillSkeleton />
      )}

      <div className="inline-flex h-control-md w-full items-center gap-2.5 rounded-full border border-input bg-white px-3.5 transition-colors hover:bg-muted/50 has-[:focus-visible]:border-ring has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50 dark:bg-input/30 dark:shadow-control-raised dark:hover:bg-input/50 md:w-auto">
        <Switch
          id="only-flagged-filter"
          size="sm"
          checked={search.onlyFlagged}
          onCheckedChange={controls.setOnlyFlagged}
        />
        <Label
          htmlFor="only-flagged-filter"
          className="cursor-pointer text-xs font-normal whitespace-nowrap md:text-sm"
        >
          მხოლოდ გადასამოწმებელი
        </Label>
      </div>

      {controls.hasActiveFilters ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-control-md rounded-full px-3 text-muted-foreground"
          onClick={controls.resetFilters}
        >
          <IconRotate data-icon="inline-start" aria-hidden="true" />
          გასუფთავება
        </Button>
      ) : null}
    </>
  )
}
