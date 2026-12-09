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
import type { AttendancePayrollPeriod } from '#/features/payroll/attendance-payroll.types'
import { PayrollMonthControl } from '../payroll-month-control'
import { PayrollPeriodIcon } from '../attendance-payroll-review/shared/payroll-period-icon'
import { PayrollPeriodTabs } from '../attendance-payroll-review/shared/payroll-period-tabs'
import type { LivePayrollSearchControls } from './hooks/use-live-payroll-search'

/** Placeholder matching the month pill until the month is known. */
function FilterPillSkeleton() {
  return (
    <Skeleton
      className="h-control-md w-full rounded-full md:w-36"
      aria-hidden="true"
    />
  )
}

/** A switch styled as a rounded filter pill, matching the toolbar's other controls. */
function SwitchPill({
  id,
  label,
  checked,
  onCheckedChange,
}: {
  id: string
  label: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  return (
    <div className="inline-flex h-control-md w-full items-center gap-2.5 rounded-full border border-input bg-white px-3.5 transition-colors hover:bg-muted/50 has-[:focus-visible]:border-ring has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50 dark:bg-input/30 dark:shadow-control-raised dark:hover:bg-input/50 md:w-auto">
      <Switch
        id={id}
        size="sm"
        checked={checked}
        onCheckedChange={onCheckedChange}
      />
      <Label
        htmlFor={id}
        className="cursor-pointer text-xs font-normal whitespace-nowrap md:text-sm"
      >
        {label}
      </Label>
    </div>
  )
}

/**
 * Search, month, period, day-part details and "only flagged" controls. Rendered inline on
 * desktop and inside the mobile filter accordion.
 */
export function LivePayrollFilters({
  controls,
  month,
  period,
  isSliceLoading,
  resultsId,
}: {
  controls: LivePayrollSearchControls
  /** Month shown by the loaded results, or the requested month while loading. */
  month: string | undefined
  period: AttendancePayrollPeriod
  /** True while a different period loads over the previous results. */
  isSliceLoading: boolean
  resultsId: string
}) {
  const { search } = controls

  return (
    <>
      <Field className="min-w-0 md:w-56 md:min-w-44">
        <FieldLabel htmlFor="payroll-search" className="sr-only">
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
            id="payroll-search"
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
        value={period}
        reselectable={(value) => isSliceLoading && value === period}
        onSelect={controls.selectPeriod}
        renderIcon={(value) =>
          // The requested period shows a spinner while its results load.
          isSliceLoading && value === search.period ? (
            <Spinner className="size-3.5" aria-hidden="true" />
          ) : (
            <PayrollPeriodIcon period={value} />
          )
        }
      />

      <SwitchPill
        id="payroll-day-parts"
        label="დღის მონაკვეთები"
        checked={search.details}
        onCheckedChange={controls.setDetails}
      />

      <SwitchPill
        id="payroll-only-flagged"
        label="მხოლოდ გადასამოწმებელი"
        checked={search.onlyFlagged}
        onCheckedChange={controls.setOnlyFlagged}
      />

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
