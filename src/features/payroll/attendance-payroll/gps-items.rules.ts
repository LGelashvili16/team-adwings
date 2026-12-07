import { DEFAULT_PAYROLL_RATE_RULES } from '../rates/payroll-rates.rules'
import { resolveSalaryTermOnDate } from './effective-terms.rules'
import { findManualOverlaps } from './gps-conflict-overlap.rules'
import { calculateHourlySegmentMinor } from './pay-amounts.rules'
import { applyDecision, hashSource } from './review-decision.rules'
import type {
  AttendancePayrollFlag,
  AttendancePayrollItem,
} from '../attendance-payroll.types'
import type {
  AttendanceSessionInput,
  GpsJobVisitPayrollInput,
} from './evaluation.types'
import type { UtcInterval } from './intervals.rules'
import type { MonthContext } from './month-context.rules'

export type GpsVisitItems = {
  items: AttendancePayrollItem[]
  itemByVisitId: Map<string, AttendancePayrollItem>
  /** Visit intervals HR counted as GPS time; ordinary hourly sessions exclude them to avoid double pay. */
  countedConflictExclusions: UtcInterval[]
  firstHalfMinor: number
  firstHalfSeconds: number
}

/** GPS visits in entry order, so the once-per-job-per-day allowance goes to the earliest completed visit. */
export function sortGpsVisits(visits: readonly GpsJobVisitPayrollInput[]) {
  return [...visits].sort(
    (a, b) =>
      a.confirmedEntryAt.getTime() - b.confirmedEntryAt.getTime() ||
      a.visitId.localeCompare(b.visitId),
  )
}

/** GPS job visits have the highest hourly precedence: one multiplier plus a once-per-job-per-day paid allowance. */
export function buildGpsVisitItems(
  ctx: MonthContext,
  sortedVisits: readonly GpsJobVisitPayrollInput[],
  ordinarySessions: readonly AttendanceSessionInput[],
): GpsVisitItems {
  const result: GpsVisitItems = {
    items: [],
    itemByVisitId: new Map(),
    countedConflictExclusions: [],
    firstHalfMinor: 0,
    firstHalfSeconds: 0,
  }
  const allowanceGranted = new Set<string>()
  const multiplierPercent = ctx.rates.gpsPercent
  const allowancePerVisitSeconds = ctx.rates.gpsAllowanceMinutes * 60

  for (const visit of sortedVisits) {
    const termOnDay = resolveSalaryTermOnDate(
      ctx.input.salaryTerms,
      visit.workDate,
    )
    if (!termOnDay || termOnDay.kind !== 'hourly') continue
    if (visit.workDate < ctx.start || visit.workDate > ctx.end) continue

    const allowanceKey = `${visit.jobId}:${visit.workDate}`
    const grantAllowance =
      visit.status === 'completed' && !allowanceGranted.has(allowanceKey)
    if (grantAllowance) allowanceGranted.add(allowanceKey)
    const allowanceSeconds = grantAllowance ? allowancePerVisitSeconds : 0
    const payableSeconds =
      visit.status === 'completed'
        ? visit.onSiteSeconds + allowanceSeconds
        : visit.onSiteSeconds

    const flags: AttendancePayrollFlag[] = []
    if (visit.status === 'conflict') flags.push('gps_conflict_manual_punch')
    else if (visit.status === 'uncertain' || visit.status === 'open')
      flags.push('gps_uncertain_visit')

    const isConflict = visit.status === 'conflict'
    const itemKind = isConflict ? 'gps_conflict' : 'gps_job_earning'
    const itemKey = `${itemKind}:${visit.visitId}`
    const overlap = isConflict
      ? findManualOverlaps(visit, ordinarySessions)
      : null

    const decided = applyDecision(
      {
        itemKey,
        itemKind,
        date: visit.workDate,
        title: isConflict
          ? `GPS დასწრების კონფლიქტი · ${visit.jobTitle} (${visit.workDate})`
          : `GPS სამუშაო · ${visit.jobTitle} (${visit.workDate})`,
        note: isConflict
          ? visit.conflictReason ||
            `GPS ვიზიტი დაემთხვა ხელით დასწრებას (${visit.jobTitle})`
          : `GPS ობიექტზე მუშაობა (${visit.jobTitle}, ${visit.workDate})`,
        sourceHash: hashSource({
          kind: itemKind,
          visitId: visit.visitId,
          jobId: visit.jobId,
          workDate: visit.workDate,
          onSiteSeconds: visit.onSiteSeconds,
          ...(isConflict
            ? {
                confirmedEntryAt: visit.confirmedEntryAt.toISOString(),
                confirmedExitAt: visit.confirmedExitAt?.toISOString() ?? null,
              }
            : {}),
          allowanceSeconds,
          status: visit.status,
          rateMinor: termOnDay.amountMinor,
          // Added only for non-default rates so decisions saved before rates became configurable stay valid.
          ...(multiplierPercent !== DEFAULT_PAYROLL_RATE_RULES.gpsPercent
            ? { multiplierPercent }
            : {}),
        }),
        calculatedSeconds: payableSeconds,
        calculatedAmountMinor: calculateHourlySegmentMinor(
          termOnDay.amountMinor,
          payableSeconds,
          multiplierPercent,
        ),
        flags,
        stage: 'salary',
        formula: {
          hourlyRateMinor: termOnDay.amountMinor,
          multiplierPercent,
          allowanceMinutes: allowanceSeconds / 60,
          jobId: visit.jobId,
          jobTitle: visit.jobTitle,
          visitId: visit.visitId,
          confirmedEntryAt: visit.confirmedEntryAt.toISOString(),
          confirmedExitAt: visit.confirmedExitAt?.toISOString() ?? null,
          onSiteSeconds: visit.onSiteSeconds,
          ...(overlap ?? {}),
          sessionIds: visit.attendanceSessionId
            ? [visit.attendanceSessionId]
            : [],
        },
      },
      ctx.input.decisionsByKey.get(itemKey) ?? null,
    )

    const pendingConflict =
      isConflict && decided.reviewStatus === 'needs_review'
    // Unreviewed GPS conflicts stay out of worked/earned totals until HR decides, preventing double counting against the overlapping manual session.
    if (pendingConflict) {
      decided.effectiveSeconds = 0
      decided.effectiveAmountMinor = 0
    }

    // When HR counts a GPS conflict visit, carve its confirmed UTC interval out of overlapping manual sessions so overlapping hours are priced once at GPS rate.
    if (
      isConflict &&
      (decided.reviewStatus === 'approved' ||
        (decided.reviewStatus === 'overridden' &&
          ((decided.effectiveSeconds ?? 0) > 0 ||
            (decided.effectiveAmountMinor ?? 0) > 0))) &&
      visit.confirmedExitAt !== null &&
      visit.confirmedExitAt.getTime() > visit.confirmedEntryAt.getTime()
    ) {
      result.countedConflictExclusions.push({
        startMs: visit.confirmedEntryAt.getTime(),
        endMs: visit.confirmedExitAt.getTime(),
      })
    }

    result.itemByVisitId.set(visit.visitId, decided)
    result.items.push(decided)

    if (
      decided.reviewStatus !== 'voided' &&
      !pendingConflict &&
      visit.workDate <= ctx.firstHalfCutoff
    ) {
      result.firstHalfMinor += decided.effectiveAmountMinor ?? 0
      result.firstHalfSeconds += decided.effectiveSeconds ?? 0
    }
  }
  return result
}
