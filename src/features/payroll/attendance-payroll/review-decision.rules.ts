import { createHash } from 'node:crypto'
import type {
  AttendancePayrollDecisionRecord,
  AttendancePayrollItem,
  AttendancePayrollReviewStatus,
} from '../attendance-payroll.types'

/** Fingerprint of the facts behind an item; a saved HR decision becomes stale when it changes. */
export function hashSource(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}

export type UndecidedPayrollItem = Omit<
  AttendancePayrollItem,
  'effectiveSeconds' | 'effectiveAmountMinor' | 'reviewStatus' | 'decision'
>

/** Applies the latest HR/admin decision to a calculated item, falling back to review when its source changed. */
export function applyDecision(
  item: UndecidedPayrollItem,
  decision: AttendancePayrollDecisionRecord | null,
): AttendancePayrollItem {
  const flags = [...item.flags]
  if (!decision) {
    const reviewStatus: AttendancePayrollReviewStatus =
      flags.length === 0 ? 'ready' : 'needs_review'
    return {
      ...item,
      flags,
      effectiveSeconds: item.calculatedSeconds,
      effectiveAmountMinor: item.calculatedAmountMinor,
      reviewStatus,
      decision: null,
    }
  }
  if (decision.sourceHash !== item.sourceHash) {
    if (!flags.includes('stale_override')) flags.push('stale_override')
    return {
      ...item,
      flags,
      effectiveSeconds: item.calculatedSeconds,
      effectiveAmountMinor: item.calculatedAmountMinor,
      reviewStatus: 'needs_review',
      decision,
    }
  }
  if (decision.action === 'voided') {
    return {
      ...item,
      flags,
      effectiveSeconds: 0,
      effectiveAmountMinor: 0,
      reviewStatus: 'voided',
      decision,
    }
  }
  if (decision.action === 'overridden') {
    return {
      ...item,
      flags,
      note: decision.note || item.note,
      effectiveSeconds: decision.overrideSeconds ?? item.calculatedSeconds,
      effectiveAmountMinor:
        decision.overrideAmountMinor ?? item.calculatedAmountMinor,
      reviewStatus: 'overridden',
      decision,
    }
  }
  return {
    ...item,
    flags,
    note: decision.note || item.note,
    effectiveSeconds: item.calculatedSeconds,
    effectiveAmountMinor: item.calculatedAmountMinor,
    // A conversion paid the item through a manual line, so the item itself is only reviewed.
    reviewStatus:
      decision.action === 'converted' ? 'resolved' : decision.action,
    decision,
  }
}
