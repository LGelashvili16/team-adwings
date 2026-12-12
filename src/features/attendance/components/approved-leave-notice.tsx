import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import {
  formatLeaveDate,
  formatLeaveEndDate,
  todayLeaveMessages,
} from '#/features/leave/leave.presentation'
import type { ApprovedLeave } from '#/features/leave/leave.types'

export function ApprovedLeaveNotice({ leave }: { leave: ApprovedLeave }) {
  return (
    <Alert variant="info" role="status">
      <AlertTitle>{todayLeaveMessages[leave.kind]}</AlertTitle>
      <AlertDescription>
        {leave.startDate === leave.endDate
          ? formatLeaveDate(leave.startDate)
          : `${formatLeaveDate(leave.startDate)} / ${formatLeaveEndDate(leave.endDate)}`}
      </AlertDescription>
    </Alert>
  )
}
