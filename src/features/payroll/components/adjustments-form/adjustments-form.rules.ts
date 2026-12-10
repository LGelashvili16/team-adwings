import type { z } from 'zod'
import { monthlyAdjustmentsFormSchema } from '#/features/payroll/monthly.schemas'
import { monthlyBounds } from '#/features/payroll/monthly.rules'
import {
  salaryAmountInput,
  salaryToMinor,
} from '#/features/payroll/salary.schemas'
import type { MonthlyDetail } from '#/features/payroll/monthly.types'
import type { MonthlyAdjustment } from '#/features/payroll/monthly.schemas'

export type AdjustmentsFormValues = z.input<typeof monthlyAdjustmentsFormSchema>
export type AdjustmentsFormOutput = z.output<
  typeof monthlyAdjustmentsFormSchema
>

/**
 * Adds the earning-month check to the shared form schema: a line belongs to the month it is saved in.
 * `requireLine` mirrors the server: a month without a draft record cannot be saved empty.
 */
export function buildAdjustmentsFormSchema(month: string, requireLine = false) {
  const { start, end } = monthlyBounds(month)
  return monthlyAdjustmentsFormSchema.superRefine(
    ({ adjustments }, context) => {
      if (requireLine && adjustments.length === 0)
        context.addIssue({
          code: 'custom',
          path: ['adjustments'],
          message: 'დაამატეთ ბონუსი, პრემია, კომპენსაცია ან ჯარიმა.',
        })
      adjustments.forEach(({ date }, index) => {
        if (date && (date < start || date > end))
          context.addIssue({
            code: 'custom',
            path: ['adjustments', index, 'date'],
            message: 'აირჩიეთ თარიღი არჩეულ თვეში.',
          })
      })
    },
  )
}

/**
 * Default date for a new line: today inside the current month, otherwise the month's first day.
 * `today` is the company-local date supplied by the caller, never read from the browser clock here.
 */
export function defaultAdjustmentDate(month: string, today: string) {
  return today.startsWith(`${month}-`) ? today : `${month}-01`
}

/** Only an existing draft may be saved with every line removed. */
export function requiresAdjustmentLine(current: MonthlyDetail['current']) {
  return current?.status !== 'draft'
}

/**
 * Initial form state. A new record starts empty: each kind has its own add button, so a
 * preset line would only be in the way. Undated legacy lines open with an empty date so
 * saving asks for one instead of guessing which half they belong to.
 */
export function resolveAdjustmentsDefaults({
  current,
}: {
  current: MonthlyDetail['current']
}): AdjustmentsFormValues {
  // A voided record's lines are not offered again.
  const existing =
    current && current.status !== 'voided' ? current.adjustments : []
  return {
    adjustments: existing.map((line) => ({
      kind: line.kind,
      date: line.date ?? '',
      amount: salaryAmountInput(line.amountMinor),
      reason: line.reason,
    })),
  }
}

/** A new, empty line of one kind dated today inside the month. */
export function newAdjustmentLine(
  kind: MonthlyAdjustment['kind'],
  month: string,
  today: string,
): AdjustmentsFormValues['adjustments'][number] {
  return {
    kind,
    date: defaultAdjustmentDate(month, today),
    amount: '',
    reason: '',
  }
}

const validAmount = /^\d{1,7}([.,]\d{1,2})?$/

/**
 * Running totals of the draft lines for the sheet: per kind and the net effect on pay, where
 * fines subtract. Amounts that are not valid yet count as zero.
 */
export function summarizeAdjustmentDrafts(
  lines: readonly { kind: MonthlyAdjustment['kind']; amount: string }[],
) {
  const byKind: Record<
    MonthlyAdjustment['kind'],
    { count: number; amountMinor: number }
  > = {
    bonus: { count: 0, amountMinor: 0 },
    premium: { count: 0, amountMinor: 0 },
    compensation: { count: 0, amountMinor: 0 },
    fine: { count: 0, amountMinor: 0 },
  }
  let netMinor = 0
  for (const line of lines) {
    const trimmed = line.amount.trim()
    const amountMinor = validAmount.test(trimmed) ? salaryToMinor(trimmed) : 0
    byKind[line.kind].count += 1
    byKind[line.kind].amountMinor += amountMinor
    netMinor += line.kind === 'fine' ? -amountMinor : amountMinor
  }
  return { byKind, netMinor }
}

/** Save request for the adjustments of one employee and month. */
export function buildAdjustmentsRequest({
  values,
  month,
  userId,
  current,
  requestId,
}: {
  values: AdjustmentsFormOutput
  month: string
  userId: string
  current: MonthlyDetail['current']
  requestId: string
}) {
  return {
    month,
    userId,
    expectedVersion: current?.version ?? 0,
    requestId,
    adjustments: values.adjustments.map((line) => ({
      kind: line.kind,
      date: line.date,
      amountMinor: salaryToMinor(line.amount),
      reason: line.reason,
    })),
  }
}
