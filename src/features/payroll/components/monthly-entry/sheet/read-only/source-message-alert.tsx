import { Link } from '@tanstack/react-router'
import { IconInfoCircle } from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import type { MonthlyDetail } from '#/features/payroll/monthly.types'

const linkClassName =
  'rounded-sm font-medium focus-visible:ring-2 focus-visible:ring-ring'

/** Explains why the record cannot be edited and links to where it can be fixed. */
export function SourceMessageAlert({
  view,
  userId,
  legacySalary,
}: {
  view: MonthlyDetail
  userId: string
  legacySalary: boolean
}) {
  return (
    <Alert variant="info" role="status">
      <IconInfoCircle aria-hidden="true" />
      <AlertDescription className="flex flex-col items-start gap-2">
        {legacySalary
          ? 'გაცემამდე განსაზღვრეთ თანამშრომლისთვის ხელზე ასაღები თანხა.'
          : view.sourceMessage}
        {view.employmentNeedsReview ? (
          view.canOpenEmployeeProfile ? (
            <Link
              className={linkClassName}
              to="/manage/employees/$employeeId"
              params={{ employeeId: userId }}
              search={{ employmentPage: 1, employmentHistoryPage: 1 }}
              hash="employment-periods"
            >
              თანამშრომლის დასაქმების პერიოდებზე გადასვლა
            </Link>
          ) : (
            <span>მიმართეთ თანამშრომლების მართვაზე უფლებამოსილ პირს.</span>
          )
        ) : view.salaryMissing || legacySalary ? (
          <Link
            className={linkClassName}
            to="/manage/payroll/$userId"
            params={{ userId }}
          >
            თანამშრომლის ხელფასზე გადასვლა
          </Link>
        ) : null}
      </AlertDescription>
    </Alert>
  )
}
