import '@tanstack/react-start/server-only'
import { premiumTimeAt } from '#/features/payroll/attendance-payroll/hourly-bands.rules'
import { readClockInPremiumsOnDate } from '#/features/payroll/server/clock-in-premiums.server'
import { getHistoricalEmployeesSchedule } from '#/features/scheduling/server/scheduling.service.server'
import type { PremiumBandName } from '#/features/payroll/attendance-payroll/hourly-bands.rules'
import type { CompanyWorkday } from '#/features/scheduling/scheduling.types'
import type { AttendanceTransaction } from './attendance.repository.server'

/** Evening or night pay band a working employee is in now, with the band's percentage of the base rate. */
export type WorkingPremium = { band: PremiumBandName; percent: number }

/**
 * Premium band each working hourly employee is in right now, for the company attendance table.
 * Hourly time earns the premium on every day except a day off, where the rest-day rate applies
 * instead. Fixed salaries get no badge: their evening and night amount is only a held payroll
 * proposal HR may void, so a live "+10%" would misstate their pay. The caller shows it only to
 * company-wide attendance readers (HR, administrators and owners).
 */
export async function readWorkingPremiums(
  tx: AttendanceTransaction,
  now: Date,
  workday: CompanyWorkday,
  working: ReadonlyArray<{
    employeeId: string
    salaryKind: 'monthly' | 'hourly' | null
  }>,
): Promise<Map<string, WorkingPremium>> {
  const result = new Map<string, WorkingPremium>()
  const paid = working.filter((row) => row.salaryKind === 'hourly')
  if (paid.length === 0) return result
  const premiums = await readClockInPremiumsOnDate(tx, workday.date)
  const { date, band } = premiumTimeAt(
    now.getTime(),
    workday.timezone,
    premiums.bands,
  )
  if (!band) return result
  const percent =
    band === 'evening' ? premiums.eveningPercent : premiums.nightPercent
  if (percent <= 100) return result

  const schedules = await getHistoricalEmployeesSchedule(tx, {
    employeeIds: paid.map((row) => row.employeeId),
    startDate: date,
    endDate: date,
  })
  for (const row of paid) {
    const kind = schedules.get(row.employeeId)?.at(0)?.kind
    if (kind !== undefined && kind !== 'day_off') {
      result.set(row.employeeId, { band, percent })
    }
  }
  return result
}
