import { Avatar, AvatarFallback } from '#/components/ui/avatar'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { accountInitials } from '#/features/access/access.presentation'
import type { AttendancePayrollReviewRow } from '#/features/payroll/attendance-payroll.types'
import { salaryKindLabels } from '#/features/payroll/salary.presentation'
import { reviewColumnHelper } from './review-columns.types'
import type { OpenEmployeeSheet } from './review-columns.types'

function SalaryKindBadge({ row }: { row: AttendancePayrollReviewRow }) {
  if (row.hasMixedSalaryKinds) {
    return <Badge variant="outline">შერეული (ფიქს. + საათ.)</Badge>
  }
  if (!row.salaryKind) return null
  return (
    <Badge variant="outline">
      {row.salaryKind === 'monthly'
        ? 'ყოველთვიური'
        : salaryKindLabels[row.salaryKind]}
    </Badge>
  )
}

function EmployeeCell({
  row,
  compact,
  onOpen,
}: {
  row: AttendancePayrollReviewRow
  /** The weekly view has seven day columns, so the employee column shrinks. */
  compact: boolean
  onOpen: OpenEmployeeSheet
}) {
  return (
    <div
      className={
        compact
          ? 'flex min-w-32 items-center gap-2.5'
          : 'flex min-w-36 items-center gap-3'
      }
    >
      <Avatar aria-hidden="true" className={compact ? 'size-7' : undefined}>
        <AvatarFallback>{accountInitials(row.employeeName)}</AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-col items-start gap-1">
        <Button
          variant="link"
          className="h-auto justify-start p-0 whitespace-normal text-left"
          aria-haspopup="dialog"
          onClick={(event) => onOpen(row, event.currentTarget)}
        >
          {row.employeeName}
        </Button>
        <SalaryKindBadge row={row} />
      </div>
    </div>
  )
}

function ReviewStatusBadge({ row }: { row: AttendancePayrollReviewRow }) {
  if (row.needsReviewCount > 0) {
    return (
      <Badge variant="yellow">გადასამოწმებელია ({row.needsReviewCount})</Badge>
    )
  }
  if (row.totalItems > 0) {
    return <Badge variant="green">მზადაა ({row.totalItems})</Badge>
  }
  return <Badge variant="secondary">ჩანაწერები არ არის</Badge>
}

/** Employee and review status lead both the period and the weekly table. */
export function buildEmployeeColumns({
  compact,
  onOpen,
}: {
  compact: boolean
  onOpen: OpenEmployeeSheet
}) {
  return [
    reviewColumnHelper.display({
      id: 'employee',
      header: 'თანამშრომელი',
      cell: ({ row }) => (
        <EmployeeCell row={row.original} compact={compact} onOpen={onOpen} />
      ),
    }),
    reviewColumnHelper.display({
      id: 'status',
      header: 'სტატუსი',
      cell: ({ row }) => <ReviewStatusBadge row={row.original} />,
    }),
  ]
}
