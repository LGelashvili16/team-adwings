import { salaryKindLabels } from './salary.presentation'
import { livePayrollBadges } from './live-payroll.presentation'
import type { AttendancePayrollPeriod } from './attendance-payroll.types'
import type { LivePayrollRow } from './live-payroll.types'

export type LivePayrollExportFormat = 'xlsx' | 'pdf'

/** Period names printed in the exported file header. */
export const livePayrollExportPeriodLabels: Record<
  AttendancePayrollPeriod,
  string
> = {
  all: 'მთელი თვე',
  first: '1/2 (1-15 რიცხვი)',
  second: '2/2 (16-დან თვის ბოლომდე)',
}

/** One employee line of the Excel and PDF exports, in tetri and seconds. */
export type LivePayrollExportLine = {
  employeeName: string
  salaryKind: string
  workedSeconds: number
  /** Null while the salary cannot be calculated; the status says why. */
  salaryMinor: number | null
  /** Business trip money outside the salary: daily money, drives and fixed trip rest days. */
  businessTripMinor: number
  /** Manual bonuses plus the automatic rest-day bonus, as in the salaries table. */
  bonusMinor: number
  premiumMinor: number
  fineMinor: number
  totalMinor: number | null
  /** The row's status badges, most urgent first, joined into one cell. */
  status: string
}

export type LivePayrollExportTotals = {
  workedSeconds: number
  salaryMinor: number
  businessTripMinor: number
  bonusMinor: number
  premiumMinor: number
  fineMinor: number
  totalMinor: number
  /** Rows whose total is unknown and therefore missing from `totalMinor`. */
  missingTotalCount: number
}

/** The same short labels as the salary type badge in the table. */
function salaryKindLabel(row: LivePayrollRow) {
  if (row.hasMixedSalaryKinds) return 'შერეული'
  if (row.salaryKind === 'monthly') return 'ყოველთვიური'
  return row.salaryKind ? salaryKindLabels[row.salaryKind] : '-'
}

/** Rows as the exports print them; the same amounts and statuses as the table on screen. */
export function livePayrollExportLines(
  rows: readonly LivePayrollRow[],
  inProgress: boolean,
): LivePayrollExportLine[] {
  return rows.map((row) => ({
    employeeName: row.employeeName.replace(/\s+/gu, ' ').trim(),
    salaryKind: salaryKindLabel(row),
    workedSeconds: row.breakdown.totalWorkedSeconds,
    salaryMinor: row.salaryMinor,
    businessTripMinor: row.breakdown.businessTripPayMinor ?? 0,
    bonusMinor: row.adjustments.bonusMinor,
    premiumMinor: row.adjustments.premiumMinor,
    fineMinor: row.adjustments.fineMinor,
    totalMinor: row.totalMinor,
    status: livePayrollBadges(row, inProgress)
      .map((badge) => badge.label)
      .join(', '),
  }))
}

/** Column sums. Unknown salaries count as missing, never as zero. */
export function livePayrollExportTotals(
  lines: readonly LivePayrollExportLine[],
): LivePayrollExportTotals {
  const totals: LivePayrollExportTotals = {
    workedSeconds: 0,
    salaryMinor: 0,
    businessTripMinor: 0,
    bonusMinor: 0,
    premiumMinor: 0,
    fineMinor: 0,
    totalMinor: 0,
    missingTotalCount: 0,
  }
  for (const line of lines) {
    totals.workedSeconds += line.workedSeconds
    totals.salaryMinor += line.salaryMinor ?? 0
    totals.businessTripMinor += line.businessTripMinor
    totals.bonusMinor += line.bonusMinor
    totals.premiumMinor += line.premiumMinor
    totals.fineMinor += line.fineMinor
    if (line.totalMinor === null) totals.missingTotalCount++
    else totals.totalMinor += line.totalMinor
  }
  return totals
}

/**
 * Whether the figures may still change: the month is not over or a row waits for a decision.
 * The file says so in its header, so a printed copy is never mistaken for a settled payroll.
 */
export function isLivePayrollExportPreliminary(
  rows: readonly Pick<LivePayrollRow, 'needsAttention'>[],
  inProgress: boolean,
) {
  return inProgress || rows.some((row) => row.needsAttention)
}

/** ASCII file name, for example `salaries-2026-12-first.xlsx`. */
export function livePayrollExportFilename(
  month: string,
  period: AttendancePayrollPeriod,
  format: LivePayrollExportFormat,
) {
  return `salaries-${month}-${period}.${format}`
}
