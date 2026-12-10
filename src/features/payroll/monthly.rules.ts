import type { MonthlyAdjustment } from './monthly.schemas'

/** First and last calendar day of a `YYYY-MM` earning month. */
export function monthlyBounds(month: string) {
  const last = new Date(`${month}-01T12:00:00Z`)
  last.setUTCMonth(last.getUTCMonth() + 1, 0)
  return { start: `${month}-01`, end: last.toISOString().slice(0, 10) }
}
export function monthlyTotals(
  baseMinor: number,
  adjustments: MonthlyAdjustment[],
) {
  const sum = (kind: MonthlyAdjustment['kind']) =>
    adjustments
      .filter((a) => a.kind === kind)
      .reduce((total, a) => total + a.amountMinor, 0)
  const bonusMinor = sum('bonus'),
    premiumMinor = sum('premium'),
    compensationMinor = sum('compensation'),
    fineMinor = sum('fine')
  return {
    bonusMinor,
    premiumMinor,
    compensationMinor,
    fineMinor,
    totalMinor:
      baseMinor + bonusMinor + premiumMinor + compensationMinor - fineMinor,
  }
}
export const monthlyAdjustmentLabels = {
  bonus: 'ბონუსი',
  premium: 'პრემია',
  compensation: 'კომპენსაცია',
  fine: 'ჯარიმა',
} as const

export const monthlyAdjustmentColumns = [
  ['bonusMinor', 'ბონუსები'],
  ['premiumMinor', 'პრემიები'],
  ['compensationMinor', 'კომპენსაციები'],
  ['fineMinor', 'ჯარიმები'],
] as const
