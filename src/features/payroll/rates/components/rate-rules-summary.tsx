import { bandWindowLabel, premiumLabel } from '../payroll-rates.rules'
import {
  fixedRestDayBonusWindow,
  formatMinutes,
} from '../payroll-rates.presentation'
import type { RateRules } from '../payroll-rates.rules'

type Audience = 'hourly' | 'monthly' | 'all'

/**
 * Read-only list of the rules. Employees see only rules that affect their pay type; review
 * thresholds are internal HR checks and are shown to managers only.
 */
export function RateRulesSummary({
  rules,
  audience = 'all',
  showReviewLimits = audience === 'all',
}: {
  rules: RateRules
  audience?: Audience
  showReviewLimits?: boolean
}) {
  const hourly = audience !== 'monthly'
  const rows: { label: string; window?: string; value: string }[] = []
  if (hourly) {
    rows.push(
      {
        label: 'დღის საათები',
        window: bandWindowLabel(rules.bands, 'daytime'),
        value: 'საბაზისო',
      },
      {
        label: 'საღამოს საათები',
        window: bandWindowLabel(rules.bands, 'evening'),
        value: premiumLabel(rules.eveningPercent),
      },
      {
        label: 'ღამის საათები',
        window: bandWindowLabel(rules.bands, 'night'),
        value: premiumLabel(rules.nightPercent),
      },
      {
        label: 'დასვენების დღე',
        window: 'მთელი დღე',
        value: premiumLabel(rules.hourlyRestDayPercent),
      },
    )
  }
  // GPS pay is a review-only reference for now, so only managers see its rules.
  if (audience === 'all') {
    rows.push(
      {
        label: 'GPS დღის საათები',
        window: bandWindowLabel(rules.gps.bands, 'daytime'),
        value: 'საბაზისო',
      },
      {
        label: 'GPS საღამოს საათები',
        window: bandWindowLabel(rules.gps.bands, 'evening'),
        value: premiumLabel(rules.gps.eveningPercent),
      },
      {
        label: 'GPS ღამის საათები',
        window: bandWindowLabel(rules.gps.bands, 'night'),
        value: premiumLabel(rules.gps.nightPercent),
      },
      {
        label: 'GPS დასვენების დღე',
        window: 'მთელი დღე',
        value: premiumLabel(rules.gps.restDayPercent),
      },
      {
        label: 'GPS დამატებითი დრო',
        window: 'ერთხელ სამუშაოზე დღეში',
        value: `+${formatMinutes(rules.gps.allowanceMinutes)}`,
      },
    )
  }
  if (audience !== 'hourly') {
    rows.push({
      label: 'დასვენების დღის ბონუსი',
      window: fixedRestDayBonusWindow(rules.fixedRestDayBasis),
      value: premiumLabel(rules.fixedRestDayBonusPercent),
    })
    rows.push({
      label: 'ზეგანაკვეთური სამუშაო',
      window: 'საათობრივი ეკვივალენტი, განრიგზე მეტ დროზე',
      value: premiumLabel(rules.fixedOvertimePercent),
    })
  }
  if (showReviewLimits) {
    rows.push(
      {
        label: 'დამატებითი დღის საათები',
        value: formatMinutes(rules.daytimeAllowanceMinutes),
      },
      {
        label: 'მოკლე ცვლის ზღვარი',
        value: formatMinutes(rules.shortRestDayMinutes),
      },
    )
  }
  return (
    <dl className="divide-y">
      {rows.map((row) => (
        <div
          key={row.label}
          className="flex min-w-0 items-baseline justify-between gap-3 py-2"
        >
          <dt className="min-w-0">
            <span className="text-sm">{row.label}</span>
            {row.window ? (
              <span className="text-caption block tabular-nums text-muted-foreground">
                {row.window}
              </span>
            ) : null}
          </dt>
          <dd className="shrink-0 text-sm font-medium tabular-nums">
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
