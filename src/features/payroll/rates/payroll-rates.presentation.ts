import { formatGeorgianMonth } from '#/lib/date-format'
import { bandWindowLabel, premiumLabel } from './payroll-rates.rules'
import type { FixedRestDayBasis, RateRules } from './payroll-rates.rules'

/** Every numeric rule field, in the order it appears in summaries and change comparisons. */
export const rateNumberFields = [
  'eveningPercent',
  'nightPercent',
  'hourlyRestDayPercent',
  'fixedRestDayBonusPercent',
  'gpsPercent',
  'gpsAllowanceMinutes',
  'daytimeAllowanceMinutes',
  'shortRestDayMinutes',
] as const
export type RateNumberField = (typeof rateNumberFields)[number]

export const rateFieldLabels: Record<RateNumberField, string> = {
  eveningPercent: 'საღამოს საათები',
  nightPercent: 'ღამის საათები',
  hourlyRestDayPercent: 'დასვენების დღე (საათობრივი)',
  fixedRestDayBonusPercent: 'დასვენების დღის ბონუსი (ფიქსირებული)',
  gpsPercent: 'GPS სამუშაო',
  gpsAllowanceMinutes: 'GPS დამატებითი დრო',
  daytimeAllowanceMinutes: 'დამატებითი დღის საათები',
  shortRestDayMinutes: 'მოკლე ცვლის ზღვარი',
}

export const fixedRestDayBasisLabels: Record<FixedRestDayBasis, string> = {
  day: 'სრული დღე',
  hour: 'ნამუშევარი საათები',
}

export const fixedRestDayBasisDescriptions: Record<FixedRestDayBasis, string> =
  {
    day: 'დღიური განაკვეთი ნებისმიერი ხანგრძლივობის მუშაობაზე, ავტომატურად.',
    hour: 'საათობრივი განაკვეთი ყოველ ნამუშევარ საათზე, HR-ის დადასტურების შემდეგ.',
  }

/** What the fixed rest-day bonus percentage is applied to, for rule summaries. */
export function fixedRestDayBonusWindow(basis: FixedRestDayBasis) {
  return basis === 'hour'
    ? 'საათობრივი განაკვეთი, ნამუშევარ საათებზე'
    : 'დღიური განაკვეთი'
}

export function isPercentField(field: RateNumberField) {
  return field.endsWith('Percent')
}

export function formatMinutes(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} წთ`
  return rest === 0 ? `${hours} სთ` : `${hours} სთ ${rest} წთ`
}

/**
 * Human value of one rule field: `+30%` style premiums, durations otherwise. The fixed rest-day
 * bonus is shown the same way: 130% of the daily rate reads as the daily rate plus 30%.
 */
export function formatRateValue(field: RateNumberField, value: number) {
  return isPercentField(field) ? premiumLabel(value) : formatMinutes(value)
}

export type RateDifference = { label: string; before: string; after: string }

/** Who a rule list is for. Employees see only what affects their pay type, never review limits. */
export type RateAudience = 'all' | 'hourly' | 'monthly'

const audienceFields: Record<RateAudience, readonly RateNumberField[]> = {
  all: rateNumberFields,
  hourly: [
    'eveningPercent',
    'nightPercent',
    'hourlyRestDayPercent',
    'gpsPercent',
    'gpsAllowanceMinutes',
  ],
  monthly: ['fixedRestDayBonusPercent'],
}

/** Field-by-field differences, including band edges, for history and the save preview. */
export function rateDifferences(
  before: RateRules,
  after: RateRules,
  audience: RateAudience = 'all',
): RateDifference[] {
  const differences: RateDifference[] = []
  const fields = audienceFields[audience]
  const bandNames = {
    daytime: 'დღის საათები',
    evening: 'საღამოს საათები',
    night: 'ღამის საათები',
  } as const
  const bandNamesShown =
    audience === 'monthly' ? [] : (['daytime', 'evening', 'night'] as const)
  for (const band of bandNamesShown) {
    const was = bandWindowLabel(before.bands, band)
    const now = bandWindowLabel(after.bands, band)
    if (was !== now)
      differences.push({
        label: `${bandNames[band]} (დრო)`,
        before: was,
        after: now,
      })
  }
  for (const field of fields) {
    if (before[field] !== after[field])
      differences.push({
        label: rateFieldLabels[field],
        before: formatRateValue(field, before[field]),
        after: formatRateValue(field, after[field]),
      })
  }
  if (
    audience !== 'hourly' &&
    before.fixedRestDayBasis !== after.fixedRestDayBasis
  )
    differences.push({
      label: 'დასვენების დღის ბონუსის გამოთვლა',
      before: fixedRestDayBasisLabels[before.fixedRestDayBasis],
      after: fixedRestDayBasisLabels[after.fixedRestDayBasis],
    })
  return differences
}

/** `იანვარი 2027-დან` style start label. */
export function startsFromLabel(month: string) {
  return `${formatGeorgianMonth(month)}-დან`
}

/** Hourly amount for a premium, e.g. 20 ₾ at 110% gives `22.00 ₾`. Exact tetri, half-up. */
export function exampleHourlyAmount(baseMinor: number, percent: number) {
  const minor = Math.round((baseMinor * percent) / 100)
  return `${(minor / 100).toFixed(2)} ₾`
}
