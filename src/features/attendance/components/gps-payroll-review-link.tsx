import { Link } from '@tanstack/react-router'
import { IconCalendarDollar } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import type { EmployeeGpsZoneVisit } from '#/features/gps/gps-visit.types'

/**
 * Opens the employee's payroll sheet on the visits' day, where GPS time is approved, adjusted or
 * voided. GPS decisions stay in payroll because they change pay; attendance only links there.
 */
export function GpsPayrollReviewLink({
  userId,
  visits,
}: {
  userId: string
  visits: readonly EmployeeGpsZoneVisit[]
}) {
  const workDate = visits.at(0)?.workDate
  if (!workDate) return null
  // Visits from several days open the month without narrowing it to one day.
  const sameDay = visits.every((visit) => visit.workDate === workDate)
  return (
    <Button
      variant="outline"
      depth="raised"
      size="sm"
      className="w-full"
      nativeButton={false}
      // Base UI marks a non-button element as a button; this one navigates.
      role="link"
      render={
        <Link
          to="/manage/payroll/monthly"
          search={{
            month: workDate.slice(0, 7),
            details: true,
            employee: userId,
            date: sameDay ? workDate : undefined,
          }}
        />
      }
    >
      <IconCalendarDollar data-icon="inline-start" aria-hidden="true" />
      ხელფასში გადამოწმება
    </Button>
  )
}
