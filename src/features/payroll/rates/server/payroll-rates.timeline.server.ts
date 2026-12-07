import '@tanstack/react-start/server-only'
import {
  normalizeStoredRateRules,
  resolveRateRulesForMonth,
} from '../payroll-rates.rules'
import * as repository from './payroll-rates.repository.server'
import type { PayrollTransaction } from '../../server/payroll-settings.repository.server'
import type { RateVersionPoint } from '../payroll-rates.rules'
import type { RatePolicyEvent } from './payroll-rates.repository.server'

/** Rule changes that are still in force: not cancellation events and not cancelled by a later event. */
export function activeChanges(
  events: readonly RatePolicyEvent[],
): RateVersionPoint[] {
  const cancelled = new Set(
    events.flatMap((event) =>
      event.cancelsVersion === null ? [] : [event.cancelsVersion],
    ),
  )
  return events.flatMap((event) =>
    event.cancelsVersion === null &&
    event.rules &&
    !cancelled.has(event.version)
      ? [
          {
            version: event.version,
            effectiveMonth: event.effectiveMonth.slice(0, 7),
            rules: normalizeStoredRateRules(event.rules),
          },
        ]
      : [],
  )
}

export async function readRateTimeline(tx: PayrollTransaction) {
  return activeChanges(await repository.listEvents(tx))
}

/**
 * Rate rules for one earning month. Every payroll calculation reads them through here so a month
 * always uses the version that applies to it, never simply the newest one.
 */
export async function resolveRatesForMonth(
  tx: PayrollTransaction,
  month: string,
) {
  return resolveRateRulesForMonth(await readRateTimeline(tx), month)
}
