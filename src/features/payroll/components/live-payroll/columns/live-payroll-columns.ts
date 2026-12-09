import type { AttendancePayrollPeriod } from '#/features/payroll/attendance-payroll.types'
import type { LivePayrollRow } from '#/features/payroll/live-payroll.types'
import type { RateRules } from '#/features/payroll/rates/payroll-rates.rules'
import { buildDayPartColumns, hasGpsActivity } from './day-part-columns'
import { buildEmployeeColumns } from './employee-columns'
import { buildPayColumns } from './pay-columns'
import { livePayrollColumnHelper } from './live-payroll-columns.types'
import type { OpenEmployeeSheet } from './live-payroll-columns.types'
import type { StartDateAction } from '#/features/payroll/hooks/use-start-date-editor'

/**
 * Employee and status, then either one salary column or the day-part bands, then the manual
 * bonuses, premiums and fines and the total.
 */
export function buildLivePayrollColumns({
  rows,
  period,
  details,
  inProgress,
  canReadPayroll,
  rates,
  onOpen,
  startDate,
}: {
  rows: readonly LivePayrollRow[]
  period: AttendancePayrollPeriod
  details: boolean
  inProgress: boolean
  canReadPayroll: boolean
  /** Rules for the shown month, used in the day-part headers. */
  rates: RateRules
  onOpen: OpenEmployeeSheet
  /** Offers the employment start date form on rows that lack it. */
  startDate: StartDateAction
}) {
  return livePayrollColumnHelper.columns([
    ...buildEmployeeColumns({ inProgress, onOpen, startDate }),
    ...(details
      ? buildDayPartColumns({ rates, showGps: hasGpsActivity(rows) })
      : []),
    ...buildPayColumns({ period, details, canReadPayroll }),
  ])
}
