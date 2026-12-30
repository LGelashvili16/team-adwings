import { Alert, AlertDescription } from '#/components/ui/alert'
import type { AttendancePayrollEmployeeDetail } from '#/features/payroll/attendance-payroll.types'
import { MixedSalaryNotice } from './mixed-salary-notice'

/** Persistent notes above the day list: mixed salary kinds, unpaid leave and the self-review block. */
export function ReviewSheetNotices({
  detail,
}: {
  detail: AttendancePayrollEmployeeDetail
}) {
  return (
    <>
      {detail.hasMixedSalaryKinds ? (
        <MixedSalaryNotice
          prorationComplete={detail.fixedProrationComplete}
          segments={detail.fixedProrationSegments}
          combinedBaseMinor={
            detail.proratedFixedMinor + detail.hourlyCalculatedMinor
          }
        />
      ) : null}

      {!detail.hasMixedSalaryKinds && detail.fixedBase?.unpaidLeaveDays ? (
        <Alert variant="info" role="status">
          <AlertDescription>
            უხელფასო Day off ან შვებულება: {detail.fixedBase.unpaidLeaveDays}{' '}
            სამუშაო დღე. ფიქსირებული ხელფასი ანაზღაურებადი სამუშაო დღეების
            პროპორციულად შემცირდა.
          </AlertDescription>
        </Alert>
      ) : null}

      {detail.canEditSelf ? (
        <Alert variant="info" role="status">
          <AlertDescription>
            საკუთარი გამოთვლების გადამოწმება ან შეცვლა დაუშვებელია.
          </AlertDescription>
        </Alert>
      ) : null}
    </>
  )
}
