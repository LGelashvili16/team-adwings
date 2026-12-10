import type { EmployeeGpsZoneVisit } from '#/features/gps/gps-visit.types'
import type { AttendancePayrollItem } from '../attendance-payroll.types'
import type { DailyLedger } from './daily-ledger.rules'
import type { GpsJobVisitPayrollInput } from './evaluation.types'
import type { MonthContext } from './month-context.rules'

/** Display summary of every GPS visit in the month, linked to its GPS reference item where one exists. */
export function summarizeGpsVisits(
  ctx: MonthContext,
  sortedVisits: readonly GpsJobVisitPayrollInput[],
  itemByVisitId: ReadonlyMap<string, AttendancePayrollItem>,
  ledger: DailyLedger,
): EmployeeGpsZoneVisit[] {
  const summaries: EmployeeGpsZoneVisit[] = []
  for (const visit of sortedVisits) {
    if (visit.workDate < ctx.start || visit.workDate > ctx.end) continue
    const matchedItem = itemByVisitId.get(visit.visitId)
    const entry: EmployeeGpsZoneVisit = {
      visitId: visit.visitId,
      jobId: visit.jobId,
      jobTitle: visit.jobTitle,
      workDate: visit.workDate,
      timezone: visit.timezone ?? ctx.input.timezone,
      confirmedEntryAt: visit.confirmedEntryAt.toISOString(),
      confirmedExitAt: visit.confirmedExitAt?.toISOString() ?? null,
      onSiteSeconds: visit.onSiteSeconds,
      visitStatus: visit.status,
      note: visit.note ?? null,
      payrollReviewStatus: matchedItem?.reviewStatus ?? null,
      payrollAmountMinor: matchedItem?.effectiveAmountMinor ?? null,
    }
    summaries.push(entry)
    const dayEntry = ledger.ensure(visit.workDate)
    dayEntry.hasGps = true
    if (!dayEntry.gpsVisits) dayEntry.gpsVisits = []
    dayEntry.gpsVisits.push(entry)
  }
  return summaries
}
