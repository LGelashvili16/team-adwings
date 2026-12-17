import { formatGeorgianMonth } from '#/lib/date-format'
import { bandWindowLabel, premiumLabel } from './payroll-rates.rules'
import type {
  FixedRestDayBasis,
  HourlyBandName,
  RateBands,
  RateRules,
} from './payroll-rates.rules'

/**
 * Every numeric rule field as a path inside `RateRules`, in the order it appears in summaries and
 * change comparisons. GPS fields live under `gps.` because the GPS counter has its own rules.
 */
export const rateNumberFields = [
  'eveningPercent',
  'nightPercent',
  'hourlyRestDayPercent',
  'fixedRestDayBonusPercent',
  'fixedOvertimePercent',
  'gps.eveningPercent',
  'gps.nightPercent',
  'gps.restDayPercent',
  'gps.allowanceMinutes',
  'gpsTravel.citySpeedKmh',
  'gpsTravel.highwaySpeedKmh',
  'gpsTravel.bufferMinutes',
  'gpsTravel.roadFactorPercent',
  'gpsTravel.reviewThresholdMinutes',
  'businessTrip.dailyAllowanceMinor',
  'businessTrip.restDayPercent',
  'daytimeAllowanceMinutes',
  'shortRestDayMinutes',
  'gpsLongVisitMinutes',
] as const
export type RateNumberField = (typeof rateNumberFields)[number]

export const rateFieldLabels: Record<RateNumberField, string> = {
  eveningPercent: 'საღამოს საათები',
  nightPercent: 'ღამის საათები',
  hourlyRestDayPercent: 'დასვენების დღე (საათობრივი)',
  fixedRestDayBonusPercent: 'დასვენების დღის ბონუსი (ფიქსირებული)',
  fixedOvertimePercent: 'ზეგანაკვეთური სამუშაო (ფიქსირებული)',
  'gps.eveningPercent': 'GPS საღამოს საათები',
  'gps.nightPercent': 'GPS ღამის საათები',
  'gps.restDayPercent': 'GPS დასვენების დღე',
  'gps.allowanceMinutes': 'GPS დამატებითი დრო',
  'gpsTravel.citySpeedKmh': 'GPS გზის სიჩქარე თბილისში',
  'gpsTravel.highwaySpeedKmh': 'GPS გზის სიჩქარე თბილისის გარეთ',
  'gpsTravel.bufferMinutes': 'GPS გზის დამატებითი წუთები',
  'gpsTravel.roadFactorPercent': 'GPS გზის კოეფიციენტი',
  'gpsTravel.reviewThresholdMinutes': 'GPS გზის გადამოწმების ზღვარი',
  'businessTrip.dailyAllowanceMinor': 'მივლინების დღიური ანაზღაურება',
  'businessTrip.restDayPercent': 'მივლინების დასვენების დღე',
  daytimeAllowanceMinutes: 'დამატებითი დღის საათები',
  shortRestDayMinutes: 'მოკლე ცვლის ზღვარი',
  gpsLongVisitMinutes: 'GPS გრძელი ვიზიტის ზღვარი',
}

/** Reads one numeric rule by its path. */
export function rateFieldValue(rules: RateRules, field: RateNumberField) {
  switch (field) {
    case 'gps.eveningPercent':
      return rules.gps.eveningPercent
    case 'gps.nightPercent':
      return rules.gps.nightPercent
    case 'gps.restDayPercent':
      return rules.gps.restDayPercent
    case 'gps.allowanceMinutes':
      return rules.gps.allowanceMinutes
    case 'gpsTravel.citySpeedKmh':
      return rules.gpsTravel.citySpeedKmh
    case 'gpsTravel.highwaySpeedKmh':
      return rules.gpsTravel.highwaySpeedKmh
    case 'gpsTravel.bufferMinutes':
      return rules.gpsTravel.bufferMinutes
    case 'gpsTravel.roadFactorPercent':
      return rules.gpsTravel.roadFactorPercent
    case 'gpsTravel.reviewThresholdMinutes':
      return rules.gpsTravel.reviewThresholdMinutes
    case 'businessTrip.dailyAllowanceMinor':
      return rules.businessTrip.dailyAllowanceMinor
    case 'businessTrip.restDayPercent':
      return rules.businessTrip.restDayPercent
    default:
      return rules[field]
  }
}

/** Upper bound of a minutes or speed field, matching the Zod schema. */
export function rateFieldMaxMinutes(field: RateNumberField) {
  if (isSpeedField(field)) return 150
  if (field === 'gps.allowanceMinutes' || field === 'gpsTravel.bufferMinutes')
    return 120
  if (field === 'gpsTravel.reviewThresholdMinutes') return 600
  return field === 'gpsLongVisitMinutes' ? 2880 : 720
}

/** Lower bound of a minutes or speed field, matching the Zod schema. */
export function rateFieldMinMinutes(field: RateNumberField) {
  if (isSpeedField(field)) return 20
  if (field === 'gpsTravel.reviewThresholdMinutes') return 10
  return field === 'gpsLongVisitMinutes' ? 60 : 0
}

function isSpeedField(field: RateNumberField) {
  return (
    field === 'gpsTravel.citySpeedKmh' || field === 'gpsTravel.highwaySpeedKmh'
  )
}

/** What a numeric rule measures, for its input suffix and formatting. */
export function rateFieldUnit(field: RateNumberField) {
  if (field === 'businessTrip.dailyAllowanceMinor') return 'money' as const
  if (isSpeedField(field)) return 'speed' as const
  return isPercentField(field) ? ('percent' as const) : ('minutes' as const)
}

export const bandNames: Record<HourlyBandName, string> = {
  daytime: 'დღის საათები',
  evening: 'საღამოს საათები',
  night: 'ღამის საათები',
}

export const fixedRestDayBasisLabels: Record<FixedRestDayBasis, string> = {
  day: 'სრული დღე',
  hour: 'ნამუშევარი საათები',
}

export const fixedRestDayBasisDescriptions: Record<FixedRestDayBasis, string> =
  {
    day: 'დღიური განაკვეთი ნებისმიერი ხანგრძლივობის მუშაობაზე. HR მას ბონუსად ამატებს.',
    hour: 'საათობრივი განაკვეთი ყოველ ნამუშევარ საათზე. HR მას ბონუსად ამატებს.',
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
  const unit = rateFieldUnit(field)
  if (unit === 'money') return `${(value / 100).toFixed(2)} ₾`
  if (unit === 'speed') return `${value} კმ/სთ`
  if (field === 'gpsTravel.roadFactorPercent') return `${value}%`
  return unit === 'percent' ? premiumLabel(value) : formatMinutes(value)
}

export type RateDifference = { label: string; before: string; after: string }

/** Who a rule list is for. Employees see only what affects their pay type, never review limits. */
export type RateAudience = 'all' | 'hourly' | 'monthly'

// GPS rules are left out for employees while GPS pay is a review-only reference amount.
const audienceFields: Record<RateAudience, readonly RateNumberField[]> = {
  all: rateNumberFields,
  hourly: ['eveningPercent', 'nightPercent', 'hourlyRestDayPercent'],
  monthly: ['fixedRestDayBonusPercent', 'fixedOvertimePercent'],
}

function bandDifferences(
  before: RateBands,
  after: RateBands,
  prefix: string,
): RateDifference[] {
  return (['daytime', 'evening', 'night'] as const).flatMap((band) => {
    const was = bandWindowLabel(before, band)
    const now = bandWindowLabel(after, band)
    return was === now
      ? []
      : [
          {
            label: `${prefix}${bandNames[band]} (დრო)`,
            before: was,
            after: now,
          },
        ]
  })
}

/** Field-by-field differences, including band edges, for history and the save preview. */
export function rateDifferences(
  before: RateRules,
  after: RateRules,
  audience: RateAudience = 'all',
): RateDifference[] {
  const differences: RateDifference[] =
    audience === 'monthly' ? [] : bandDifferences(before.bands, after.bands, '')
  if (audience === 'all')
    differences.push(
      ...bandDifferences(before.gps.bands, after.gps.bands, 'GPS '),
    )
  for (const field of audienceFields[audience]) {
    const was = rateFieldValue(before, field)
    const now = rateFieldValue(after, field)
    if (was !== now)
      differences.push({
        label: rateFieldLabels[field],
        before: formatRateValue(field, was),
        after: formatRateValue(field, now),
      })
  }
  if (
    audience === 'all' &&
    before.gpsTravel.enabled !== after.gpsTravel.enabled
  )
    differences.push({
      label: 'GPS გზის ანაზღაურება',
      before: before.gpsTravel.enabled ? 'ჩართულია' : 'გამორთულია',
      after: after.gpsTravel.enabled ? 'ჩართულია' : 'გამორთულია',
    })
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

/** The editor's rule groups, one card each, ordered by who they affect. */
export type RateSection = 'clock' | 'gps' | 'fixed' | 'trip' | 'review'

function sectionValues(section: RateSection, rules: RateRules) {
  switch (section) {
    case 'clock':
      return [
        rules.bands.daytimeStart,
        rules.bands.eveningStart,
        rules.bands.nightStart,
        rules.eveningPercent,
        rules.nightPercent,
        rules.hourlyRestDayPercent,
      ]
    case 'gps':
      return [
        rules.gps.bands.daytimeStart,
        rules.gps.bands.eveningStart,
        rules.gps.bands.nightStart,
        rules.gps.eveningPercent,
        rules.gps.nightPercent,
        rules.gps.restDayPercent,
        rules.gps.allowanceMinutes,
        rules.gpsTravel.enabled,
        rules.gpsTravel.citySpeedKmh,
        rules.gpsTravel.highwaySpeedKmh,
        rules.gpsTravel.bufferMinutes,
        rules.gpsTravel.roadFactorPercent,
        rules.gpsTravel.reviewThresholdMinutes,
      ]
    case 'fixed':
      return [
        rules.fixedRestDayBonusPercent,
        rules.fixedRestDayBasis,
        rules.fixedOvertimePercent,
      ]
    case 'trip':
      return [
        rules.businessTrip.dailyAllowanceMinor,
        rules.businessTrip.restDayPercent,
      ]
    case 'review':
      return [
        rules.daytimeAllowanceMinutes,
        rules.shortRestDayMinutes,
        rules.gpsLongVisitMinutes,
      ]
  }
}

/**
 * How many fields of one group differ from the rules that would otherwise apply, so each card
 * can say it holds unsaved edits. A cleared number field (NaN) counts as changed.
 */
export function changedRuleCount(
  section: RateSection,
  before: RateRules,
  after: RateRules,
) {
  const was = sectionValues(section, before)
  const now = sectionValues(section, after)
  return now.filter((value, index) => !Object.is(value, was[index])).length
}

export const rateSections = [
  'clock',
  'gps',
  'fixed',
  'trip',
  'review',
] as const satisfies readonly RateSection[]

/**
 * The editor group a form field belongs to, from its TanStack Form name, so a tab can show
 * that it holds a validation error. Fields outside the rules (month, reason) have no group.
 */
export function rateSectionOfField(name: string): RateSection | null {
  if (name.startsWith('rules.gps.') || name.startsWith('rules.gpsTravel.'))
    return 'gps'
  if (name.startsWith('rules.businessTrip.')) return 'trip'
  if (
    name.startsWith('rules.bands') ||
    name === 'rules.eveningPercent' ||
    name === 'rules.nightPercent' ||
    name === 'rules.hourlyRestDayPercent'
  )
    return 'clock'
  if (
    name.startsWith('rules.fixedRestDay') ||
    name === 'rules.fixedOvertimePercent'
  )
    return 'fixed'
  if (
    name === 'rules.daytimeAllowanceMinutes' ||
    name === 'rules.shortRestDayMinutes' ||
    name === 'rules.gpsLongVisitMinutes'
  )
    return 'review'
  return null
}
