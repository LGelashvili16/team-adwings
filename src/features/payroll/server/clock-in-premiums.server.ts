import '@tanstack/react-start/server-only'
import { resolveRatesForMonth } from '../rates/server/payroll-rates.timeline.server'
import type { PayrollTransaction } from './payroll-settings.repository.server'
import type { RateBands } from '../rates/payroll-rates.rules'

export type ClockInPremiums = {
  bands: RateBands
  eveningPercent: number
  nightPercent: number
}

/**
 * Read-only interface for attendance: the clock-in day parts and the evening and night
 * percentages in force for the earning month of a company-local `YYYY-MM-DD` date. Attendance
 * shows the live premium badge from them, so the badge always matches how payroll prices the time.
 */
export async function readClockInPremiumsOnDate(
  tx: PayrollTransaction,
  date: string,
): Promise<ClockInPremiums> {
  const { rules } = await resolveRatesForMonth(tx, date.slice(0, 7))
  return {
    bands: rules.bands,
    eveningPercent: rules.eveningPercent,
    nightPercent: rules.nightPercent,
  }
}
