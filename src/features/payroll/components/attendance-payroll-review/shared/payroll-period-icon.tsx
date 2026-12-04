import { IconCalendarMonth, IconCircleHalf2 } from '@tabler/icons-react'
import { cn } from 'cn'
import type { AttendancePayrollPeriod } from '#/features/payroll/attendance-payroll.types'

/** Whole month uses a calendar; the halves use a half circle mirrored for the first half. */
export function PayrollPeriodIcon({
  period,
  className = 'size-3.5',
}: {
  period: AttendancePayrollPeriod
  className?: string
}) {
  if (period === 'all') {
    return <IconCalendarMonth className={className} aria-hidden="true" />
  }
  return (
    <IconCircleHalf2
      className={cn(className, period === 'first' && '-scale-x-100')}
      aria-hidden="true"
    />
  )
}
