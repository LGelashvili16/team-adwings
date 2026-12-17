import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import {
  bandNames,
  fixedRestDayBonusWindow,
  formatMinutes,
} from '../payroll-rates.presentation'
import { bandWindowLabel, premiumLabel } from '../payroll-rates.rules'
import type { HourlyBandName, RateRules } from '../payroll-rates.rules'

type Cell = { value: string; window: string }

const bands = ['daytime', 'evening', 'night'] as const

function bandCell(rules: RateRules, band: HourlyBandName, gps: boolean): Cell {
  const counter = gps ? rules.gps : rules
  const percent =
    band === 'daytime'
      ? 100
      : band === 'evening'
        ? counter.eveningPercent
        : counter.nightPercent
  return {
    value: band === 'daytime' ? 'საბაზისო' : premiumLabel(percent),
    window: bandWindowLabel(counter.bands, band),
  }
}

function MatrixCell({ cell }: { cell: Cell }) {
  return (
    <TableCell className="align-top">
      <span className="block font-medium tabular-nums">{cell.value}</span>
      <span className="text-caption block tabular-nums text-muted-foreground">
        {cell.window}
      </span>
    </TableCell>
  )
}

/**
 * Read-only comparison of the clock-in and GPS counters, one row per day part, followed by
 * the rules that exist for only one pay type. Used for people who can see but not edit rules.
 */
export function RateRulesMatrix({ rules }: { rules: RateRules }) {
  const facts = [
    {
      label: 'ფიქსირებული ხელფასის ბონუსი',
      window: fixedRestDayBonusWindow(rules.fixedRestDayBasis),
      value: premiumLabel(rules.fixedRestDayBonusPercent),
    },
    {
      label: 'ფიქსირებული ხელფასის ზეგანაკვეთური სამუშაო',
      window: 'საათობრივი ეკვივალენტი, განრიგზე მეტ დროზე',
      value: premiumLabel(rules.fixedOvertimePercent),
    },
    {
      label: 'GPS დამატებითი დრო',
      window: 'ერთხელ ზონაში ყოფნაზე',
      value: `+${formatMinutes(rules.gps.allowanceMinutes)}`,
    },
    {
      label: 'GPS გზა',
      window: rules.gpsTravel.enabled
        ? `გზის მარშრუტით; მის გარეშე თბილისში ${rules.gpsTravel.citySpeedKmh} კმ/სთ, გარეთ ${rules.gpsTravel.highwaySpeedKmh} კმ/სთ`
        : 'არ ანაზღაურდება',
      value: rules.gpsTravel.enabled ? 'საბაზისო' : 'გამორთულია',
    },
    {
      label: 'მივლინების დღიური',
      window: 'ახალი მივლინების ნაგულისხმევი, თითო დღეზე',
      value: `${(rules.businessTrip.dailyAllowanceMinor / 100).toFixed(2)} ₾`,
    },
    {
      label: 'მივლინება დასვენების დღეს',
      window: '8 საათი, საბაზისო განაკვეთიდან',
      value: premiumLabel(rules.businessTrip.restDayPercent),
    },
    {
      label: 'დამატებითი დღის საათები',
      window: 'გადამოწმების ზღვარი',
      value: formatMinutes(rules.daytimeAllowanceMinutes),
    },
    {
      label: 'მოკლე ცვლის ზღვარი',
      window: 'გადამოწმების ზღვარი',
      value: formatMinutes(rules.shortRestDayMinutes),
    },
    {
      label: 'GPS გრძელი ვიზიტის ზღვარი',
      window: 'გადამოწმების ზღვარი',
      value: formatMinutes(rules.gpsLongVisitMinutes),
    },
    {
      label: 'GPS გზის გადამოწმების ზღვარი',
      window: 'დაგეგმილზე მეტი გზა',
      value: formatMinutes(rules.gpsTravel.reviewThresholdMinutes),
    },
  ]
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="overflow-x-auto rounded-xl border">
        <Table className="min-w-md">
          <TableHeader>
            <TableRow className="bg-muted/30 hover:bg-muted/30">
              <TableHead>მონაკვეთი</TableHead>
              <TableHead>საათობრივი</TableHead>
              <TableHead>GPS სამუშაოები</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {bands.map((band) => (
              <TableRow key={band}>
                <TableCell className="align-top font-medium">
                  {bandNames[band]}
                </TableCell>
                <MatrixCell cell={bandCell(rules, band, false)} />
                <MatrixCell cell={bandCell(rules, band, true)} />
              </TableRow>
            ))}
            <TableRow>
              <TableCell className="align-top font-medium">
                დასვენების დღე
              </TableCell>
              <MatrixCell
                cell={{
                  value: premiumLabel(rules.hourlyRestDayPercent),
                  window: 'მთელი დღე',
                }}
              />
              <MatrixCell
                cell={{
                  value: premiumLabel(rules.gps.restDayPercent),
                  window: 'მთელი დღე',
                }}
              />
            </TableRow>
          </TableBody>
        </Table>
      </div>
      <dl className="grid gap-x-6 sm:grid-cols-2">
        {facts.map((fact) => (
          <div
            key={fact.label}
            className="flex min-w-0 items-baseline justify-between gap-3 border-b py-2.5"
          >
            <dt className="min-w-0">
              <span className="text-sm">{fact.label}</span>
              <span className="text-caption block text-muted-foreground">
                {fact.window}
              </span>
            </dt>
            <dd className="shrink-0 text-sm font-medium tabular-nums">
              {fact.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
