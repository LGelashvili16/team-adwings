import { Avatar, AvatarFallback } from '#/components/ui/avatar'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { accountInitials } from '#/features/access/access.presentation'
import type { LivePayrollRow } from '#/features/payroll/live-payroll.types'
import { livePayrollBadges } from '#/features/payroll/live-payroll.presentation'
import { salaryKindLabels } from '#/features/payroll/salary.presentation'
import { livePayrollColumnHelper } from './live-payroll-columns.types'
import { RowFixButton } from './column-cells'
import { canDefineSalary } from './salary-link'
import type { StartDateAction } from '#/features/payroll/hooks/use-start-date-editor'
import type { SalaryTermsAction } from '#/features/payroll/hooks/use-salary-terms-editor'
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

/**
 * The start date comes first: without it the salary cannot be calculated, so the salary
 * link appears only once the start date exists, matching the badge that is shown. The salary
 * link normally sits in the salary column; it moves here only while that column is hidden.
 */
function StatusBadges({
  row,
  inProgress,
  startDate,
  salaryTerms,
  showSalaryLink,
}: {
  row: LivePayrollRow
  inProgress: boolean
  startDate: StartDateAction
  salaryTerms: SalaryTermsAction
  showSalaryLink: boolean
}) {
  const target = { userId: row.userId, name: row.employeeName }
  return (
    <div className="flex min-w-32 flex-col items-start gap-1">
      <div className="flex flex-wrap gap-1">
        {livePayrollBadges(row, inProgress).map((badge) => (
          <Badge key={badge.label} variant={badge.variant}>
            {badge.label}
          </Badge>
        ))}
      </div>
      {row.employment === 'unknown' ? (
        startDate.canAdd(row.userId) ? (
          <RowFixButton
            pending={startDate.pendingUserId === row.userId}
            accessibleName={`${row.employeeName}: დასაქმების თარიღის დამატება`}
            label="თარიღის დამატება"
            onClick={() => void startDate.start(target)}
          />
        ) : null
      ) : showSalaryLink && canDefineSalary(row, salaryTerms) ? (
        <RowFixButton
          pending={salaryTerms.pendingUserId === row.userId}
          accessibleName={`${row.employeeName}: ხელფასის განსაზღვრა`}
          label="ხელფასის განსაზღვრა"
          onClick={() => void salaryTerms.start(target)}
        />
      ) : null}
    </div>
  )
}

/** Employee and status lead the table in every view. */
export function buildEmployeeColumns({
  inProgress,
  onOpen,
  startDate,
  salaryTerms,
  showSalaryLink,
}: {
  inProgress: boolean
  onOpen: OpenEmployeeSheet
  startDate: StartDateAction
  salaryTerms: SalaryTermsAction
  /** True while the salary column is hidden, so the status column offers the salary link. */
  showSalaryLink: boolean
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
          salaryTerms={salaryTerms}
          showSalaryLink={showSalaryLink}
        />
      ),
    }),
  ]
}
