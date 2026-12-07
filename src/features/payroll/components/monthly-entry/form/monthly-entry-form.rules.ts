import type { z } from 'zod'
import { monthlyFormSchema } from '#/features/payroll/monthly.schemas'
import {
  hourlyBase,
  monthlyTotals,
  paymentDateIssue,
} from '#/features/payroll/monthly.rules'
import {
  salaryAmountInput,
  salaryToMinor,
} from '#/features/payroll/salary.schemas'
import type {
  MonthlyDetail,
  MonthlySource,
} from '#/features/payroll/monthly.types'

export type MonthlyEntryFormValues = z.input<typeof monthlyFormSchema>
export type MonthlyEntryFormOutput = z.output<typeof monthlyFormSchema>
export type MonthlyEntrySection = 'salary' | 'adjustments'
type MonthlyPayments = MonthlyDetail['payments']

/**
 * The base already paid for the month: the salary stage payment plus the
 * first-half payment when one was made. Null until the salary stage is paid.
 */
export function paidBaseMinor(payments: MonthlyPayments): number | null {
  const salaryPayment = payments.find(({ stage }) => stage === 'salary')
  if (!salaryPayment) return null
  const firstPayment = payments.find(({ stage }) => stage === 'first')
  return salaryPayment.baseMinor + (firstPayment?.baseMinor ?? 0)
}

/**
 * Adds the payment date checks to the shared monthly form schema. A date that
 * is already saved is accepted as is, so an old record stays editable after
 * its payment window moved.
 */
export function buildMonthlyEntryFormSchema({
  month,
  current,
  paymentWindows,
}: {
  month: string
  current: MonthlyDetail['current']
  paymentWindows: MonthlyDetail['paymentWindows']
}) {
  return monthlyFormSchema.superRefine(({ paymentDates }, context) => {
    for (const stage of ['salary', 'adjustments'] as const) {
      const date = paymentDates[stage]
      if (!date || date === current?.paymentDates?.[stage]) continue
      const opening = paymentWindows.find(
        (window) => window.stage === stage,
      )?.start
      const issue = paymentDateIssue(month, date, opening)
      if (issue) {
        context.addIssue({
          code: 'custom',
          path: ['paymentDates', stage],
          message: issue,
        })
      }
    }
  })
}

/**
 * Initial base amount, in order of precedence: what was already paid, the
 * saved base when it still applies, the attendance-based suggestion, and
 * finally the agreed monthly salary.
 */
function resolveDefaultBaseMinor({
  source,
  current,
  payments,
  suggestedBaseMinor,
}: {
  source: MonthlySource | null
  current: MonthlyDetail['current']
  payments: MonthlyPayments
  suggestedBaseMinor: number | null
}): number | null {
  const paidBase = paidBaseMinor(payments)
  const salaryPaid = paidBase !== null
  // A saved base that only mirrored a replaced agreement amount is stale.
  const replacedAgreementAmount =
    !salaryPaid &&
    source?.salary.kind === 'monthly' &&
    current?.salary?.kind === 'monthly' &&
    source.salary.version !== current.salary.version &&
    current.baseMinor === current.salary.amountMinor
  const savedBase =
    current?.salary &&
    !replacedAgreementAmount &&
    (!source?.requiresBaseConfirmation || current.manualBase || salaryPaid)
      ? current.baseMinor
      : null
  return (
    paidBase ??
    savedBase ??
    suggestedBaseMinor ??
    (source?.salary.kind === 'monthly' ? source.salary.amountMinor : null)
  )
}

export function resolveMonthlyEntryDefaults({
  source,
  current,
  payments,
  suggestedBaseMinor,
}: {
  source: MonthlySource | null
  current: MonthlyDetail['current']
  payments: MonthlyPayments
  suggestedBaseMinor: number | null
}): MonthlyEntryFormValues {
  const adjustmentsOnly = !source
  // A voided record's adjustments are not offered again in the adjustments-only form.
  const existingAdjustments =
    current && (!adjustmentsOnly || current.status !== 'voided')
      ? current.adjustments
      : []
  const defaultBase = resolveDefaultBaseMinor({
    source,
    current,
    payments,
    suggestedBaseMinor,
  })
  return {
    hours: source && current ? String(current.workedSeconds / 3600) : '0',
    base: defaultBase === null ? '' : salaryAmountInput(defaultBase),
    manualBase:
      !!source &&
      (source.requiresBaseConfirmation || (current?.manualBase ?? false)),
    firstPayment:
      current?.firstPaymentMinor != null
        ? salaryAmountInput(current.firstPaymentMinor)
        : '',
    fineStage: current?.fineStage ?? null,
    paymentDates: {
      salary: current?.paymentDates?.salary ?? '',
      adjustments: current?.paymentDates?.adjustments ?? '',
    },
    adjustments:
      adjustmentsOnly && !existingAdjustments.length
        ? [{ kind: 'bonus', amount: '', reason: '' }]
        : existingAdjustments.map((adjustment) => ({
            kind: adjustment.kind,
            amount: salaryAmountInput(adjustment.amountMinor),
            reason: adjustment.reason,
          })),
  }
}

/** Fields shared by the adjustments-only and the full employee save requests. */
export function buildMonthlyAdjustmentsRequest({
  values,
  month,
  userId,
  current,
  requestId,
}: {
  values: MonthlyEntryFormOutput
  month: string
  userId: string
  current: MonthlyDetail['current']
  requestId: string
}) {
  const paymentDates = {
    ...(values.paymentDates.salary
      ? { salary: values.paymentDates.salary }
      : {}),
    ...(values.paymentDates.adjustments
      ? { adjustments: values.paymentDates.adjustments }
      : {}),
  }
  return {
    month,
    userId,
    expectedVersion: current?.version ?? 0,
    requestId,
    // Saved dates are always sent so clearing every date removes them.
    ...(current?.paymentDates || Object.keys(paymentDates).length
      ? { paymentDates }
      : {}),
    ...(values.adjustments.some((item) => item.kind === 'fine')
      ? { fineStage: values.fineStage }
      : {}),
    adjustments: values.adjustments.map((adjustment) => ({
      kind: adjustment.kind,
      amountMinor: salaryToMinor(adjustment.amount),
      reason: adjustment.reason,
    })),
  }
}

/** Salary fields added to the shared request when a salary source exists. */
export function buildMonthlySalaryFields({
  values,
  source,
  canEditFirstPayment,
}: {
  values: MonthlyEntryFormOutput
  source: MonthlySource
  canEditFirstPayment: boolean
}) {
  return {
    sourceToken: source.sourceToken,
    // Hours are entered with two decimals; hundredths of an hour are 36 seconds.
    workedSeconds:
      source.salary.kind === 'hourly' ? salaryToMinor(values.hours) * 36 : 0,
    baseOverrideMinor: values.manualBase ? salaryToMinor(values.base) : null,
    ...(canEditFirstPayment
      ? {
          firstPaymentMinor: values.firstPayment
            ? salaryToMinor(values.firstPayment)
            : null,
        }
      : {}),
  }
}

/** The tab that holds the first invalid field. */
export function sectionForInvalidField(
  field: PropertyKey | undefined,
): MonthlyEntrySection {
  return field === 'adjustments' ||
    field === 'fineStage' ||
    field === 'paymentDates'
    ? 'adjustments'
    : 'salary'
}

/** Live month total for the current draft, or null while the draft is invalid. */
type MonthlyPreviewInput = {
  values: MonthlyEntryFormValues
  source: MonthlySource
  paidBase: number | null
}

export function previewMonthlyTotalMinor(
  input: MonthlyPreviewInput,
): number | null {
  return previewMonthlyTotals(input)?.totalMinor ?? null
}

/** Live salary and adjustment subtotals of the draft; null while it is invalid. */
export function previewMonthlyTotals({
  values,
  source,
  paidBase,
}: MonthlyPreviewInput) {
  const parsed = monthlyFormSchema.safeParse(values)
  if (!parsed.success) return null
  const base =
    paidBase ??
    (values.manualBase
      ? salaryToMinor(values.base)
      : source.salary.kind === 'monthly'
        ? source.salary.amountMinor
        : hourlyBase(
            source.salary.amountMinor,
            salaryToMinor(values.hours) * 36,
          ))
  return {
    baseMinor: base,
    ...monthlyTotals(
      base,
      values.adjustments.map((adjustment) => ({
        ...adjustment,
        amountMinor: salaryToMinor(adjustment.amount),
      })),
    ),
  }
}
