import type { EmployeeGpsZoneVisit } from '#/features/gps/gps-visit.types'
import type { AttendancePayrollItem } from '../attendance-payroll.types'
import type { DailyLedger } from './daily-ledger.rules'
import type { GpsJobVisitPayrollInput } from './evaluation.types'
import type { MonthContext } from './month-context.rules'

/** Display summary of every GPS visit in the month, linked to its payroll item where one exists. */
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
      mode: visit.mode ?? 'automatic',
      visitStatus:
        visit.visitStatus ??
        (visit.status === 'open'
          ? 'open'
          : visit.status === 'uncertain'
            ? 'uncertain'
            : 'completed'),
      crewOutcome:
        visit.crewOutcome ??
        (visit.status === 'conflict'
          ? 'conflict_open_session'
          : visit.status === 'open'
            ? 'clocked_in'
            : 'completed'),
      conflictReason: visit.conflictReason ?? null,
      attendanceSessionId: visit.attendanceSessionId ?? null,
      payrollReviewStatus: matchedItem?.reviewStatus ?? null,
      payrollAmountMinor: matchedItem
        ? matchedItem.itemKind === 'gps_conflict' &&
          matchedItem.reviewStatus === 'needs_review'
          ? matchedItem.calculatedAmountMinor
          : matchedItem.effectiveAmountMinor
        : null,
    }
    summaries.push(entry)
    const dayEntry = ledger.ensure(visit.workDate)
    dayEntry.hasGps = true
    if (!dayEntry.gpsVisits) dayEntry.gpsVisits = []
    dayEntry.gpsVisits.push(entry)
  }
  return summaries
}
