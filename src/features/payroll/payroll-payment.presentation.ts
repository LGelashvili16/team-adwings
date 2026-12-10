/**
 * Stages of payments recorded before payouts were retired on 2026-12-09. The app no longer
 * records payments; these labels only describe the history shown in the employee's archive.
 */
export type PayStage = 'first' | 'salary' | 'adjustments'

const payStageLabels = {
  first: 'ხელფასის პირველი ნაწილი',
  salary: 'ხელფასის მეორე ნაწილი',
  adjustments: 'ბონუსები და პრემიები',
} as const satisfies Record<PayStage, string>

/** A month paid in one salary payment calls it simply the salary payment. */
export function payStageLabel(stage: PayStage, twice: boolean) {
  return stage === 'salary' && !twice
    ? 'ხელფასის გადახდა'
    : payStageLabels[stage]
}
