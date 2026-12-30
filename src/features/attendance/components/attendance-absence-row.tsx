import { Badge } from '#/components/ui/badge'
import { TableCell, TableRow } from '#/components/ui/table'
import { LeaveKindBadge } from '#/features/leave/components/leave-kind-badge'
import {
  statusLabels,
  statusVariants,
} from '#/features/leave/leave.presentation'
import type { AbsenceHistoryItem } from '#/features/leave/leave.types'
import { formatAttendanceDate } from '../attendance.presentation'

/** An absence request inside an attendance table: its dates, then type and status across the row. */
export function AttendanceAbsenceRow({
  absence,
  columnCount,
  cellClassName,
}: {
  absence: AbsenceHistoryItem
  /** Visible columns of the surrounding table. */
  columnCount: number
  /** Padding and text size of the surrounding table's cells. */
  cellClassName: string
}) {
  const { startDate, endDate } = absence
  return (
    <TableRow data-slot="attendance-absence-row">
      <TableCell className={cellClassName}>
        <span className="font-medium whitespace-nowrap tabular-nums">
          {formatAttendanceDate(startDate, true)}
          {endDate === startDate
            ? null
            : ` - ${endDate ? formatAttendanceDate(endDate, true) : 'მიმდინარე'}`}
        </span>
      </TableCell>
      <TableCell colSpan={columnCount - 1} className={cellClassName}>
        <div className="flex flex-wrap items-center gap-1.5">
          <LeaveKindBadge kind={absence.kind} />
          <Badge variant={statusVariants[absence.status]}>
            {statusLabels[absence.status]}
          </Badge>
        </div>
      </TableCell>
    </TableRow>
  )
}
