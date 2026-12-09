import { Avatar, AvatarFallback } from '#/components/ui/avatar'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Spinner } from '#/components/ui/spinner'
import { accountInitials } from '#/features/access/access.presentation'
import type { LivePayrollRow } from '#/features/payroll/live-payroll.types'
import { livePayrollBadges } from '#/features/payroll/live-payroll.presentation'
import { salaryKindLabels } from '#/features/payroll/salary.presentation'
import { livePayrollColumnHelper } from './live-payroll-columns.types'
import type { StartDateAction } from '#/features/payroll/hooks/use-start-date-editor'
import type { OpenEmployeeSheet } from './live-payroll-columns.types'

function SalaryKindBadge({ row }: { row: LivePayrollRow }) {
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
  onOpen,
}: {
  row: LivePayrollRow
  onOpen: OpenEmployeeSheet
}) {
  return (
    <div className="flex min-w-36 items-center gap-3">
      <Avatar aria-hidden="true">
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

function StatusBadges({
  row,
  inProgress,
  startDate,
}: {
  row: LivePayrollRow
  inProgress: boolean
  startDate: StartDateAction
}) {
  const pending = startDate.pendingUserId === row.userId
  return (
    <div className="flex min-w-32 flex-col items-start gap-1">
      <div className="flex flex-wrap gap-1">
        {livePayrollBadges(row, inProgress).map((badge) => (
          <Badge key={badge.label} variant={badge.variant}>
            {badge.label}
          </Badge>
        ))}
      </div>
      {row.employment === 'unknown' && startDate.canAdd(row.userId) ? (
        <Button
          variant="link"
          size="xs"
          className="h-auto p-0 text-left whitespace-normal"
          disabled={pending}
          aria-busy={pending}
          aria-label={`${row.employeeName}: დასაქმების თარიღის დამატება`}
          onClick={() =>
            void startDate.start({
              userId: row.userId,
              name: row.employeeName,
            })
          }
        >
          {pending ? (
            <Spinner data-icon="inline-start" aria-hidden="true" />
          ) : null}
          თარიღის დამატება
        </Button>
      ) : null}
    </div>
  )
}

/** Employee and status lead the table in every view. */
export function buildEmployeeColumns({
  inProgress,
  onOpen,
  startDate,
}: {
  inProgress: boolean
  onOpen: OpenEmployeeSheet
  startDate: StartDateAction
}) {
  return [
    livePayrollColumnHelper.display({
      id: 'employee',
      header: 'თანამშრომელი',
      cell: ({ row }) => <EmployeeCell row={row.original} onOpen={onOpen} />,
    }),
    livePayrollColumnHelper.display({
      id: 'status',
      header: 'სტატუსი',
      cell: ({ row }) => (
        <StatusBadges
          row={row.original}
          inProgress={inProgress}
          startDate={startDate}
        />
      ),
    }),
  ]
}
