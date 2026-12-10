import type { LivePayrollRow } from '#/features/payroll/live-payroll.types'
import type { SalaryTermsAction } from '#/features/payroll/hooks/use-salary-terms-editor'

/**
 * Whether a row offers the salary link: it has a start date but no salary, matching the
 * "ხელფასი არ არის განსაზღვრული" badge, and the actor may set this employee's salary.
 */
export function canDefineSalary(
  row: Pick<LivePayrollRow, 'userId' | 'employment' | 'salaryKind'>,
  salaryTerms: Pick<SalaryTermsAction, 'canAdd'>,
) {
  return (
    row.employment !== 'unknown' &&
    row.salaryKind === null &&
    salaryTerms.canAdd(row.userId)
  )
}
