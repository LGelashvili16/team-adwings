import type { ReactNode } from 'react'
import { Tabs, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { attendancePayrollPeriodSchema } from '#/features/payroll/attendance-payroll.schemas'
import {
  attendancePayrollPeriodCompactLabels,
  attendancePayrollPeriodLabels,
} from '#/features/payroll/attendance-payroll.presentation'
import type { AttendancePayrollPeriod } from '#/features/payroll/attendance-payroll.types'
import { PayrollPeriodIcon } from './payroll-period-icon'

/**
 * Whole-month / first-half / second-half tabs, shared by the review page and
 * the employee sheet. Base UI reports no change when the already active tab is
 * clicked, so `reselectable` lets a click on that tab still report its period:
 * needed when a week replaces the period (no tab looks active) or while the
 * requested period is still loading.
 */
export function PayrollPeriodTabs({
  value,
  onSelect,
  reselectable,
  ariaLabel,
  className,
  listClassName,
  triggerClassName,
  idPrefix,
  controlsId,
  renderIcon,
}: {
  /** Null when a narrower scope such as a week replaces the period. */
  value: AttendancePayrollPeriod | null
  onSelect: (period: AttendancePayrollPeriod) => void
  reselectable: boolean | ((period: AttendancePayrollPeriod) => boolean)
  ariaLabel: string
  className?: string
  listClassName?: string
  triggerClassName?: string
  /** Gives each trigger the id `${idPrefix}-${period}`. */
  idPrefix?: string
  /** Id of the results region these tabs control. */
  controlsId?: string
  renderIcon?: (period: AttendancePayrollPeriod) => ReactNode
}) {
  const isReselectable = (period: AttendancePayrollPeriod) =>
    typeof reselectable === 'function' ? reselectable(period) : reselectable

  return (
    <Tabs
      className={className}
      value={value}
      onValueChange={(next) => {
        const parsed = attendancePayrollPeriodSchema.safeParse(next)
        if (parsed.success) onSelect(parsed.data)
      }}
    >
      <TabsList
        aria-label={ariaLabel}
        activateOnFocus={false}
        className={listClassName}
      >
        {attendancePayrollPeriodSchema.options.map((period) => (
          <TabsTrigger
            key={period}
            id={idPrefix ? `${idPrefix}-${period}` : undefined}
            value={period}
            type="button"
            aria-label={attendancePayrollPeriodLabels[period]}
            aria-controls={controlsId}
            onClick={
              isReselectable(period) ? () => onSelect(period) : undefined
            }
            className={triggerClassName}
          >
            {renderIcon ? (
              renderIcon(period)
            ) : (
              <PayrollPeriodIcon period={period} />
            )}
            {attendancePayrollPeriodCompactLabels[period]}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}
