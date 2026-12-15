import { IconInfoCircle } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '#/components/ui/popover'
import { Separator } from '#/components/ui/separator'
import { formatMinutes } from '../rates/payroll-rates.presentation'
import {
  bandWindowLabel,
  multiplierLabel,
  premiumLabel,
} from '../rates/payroll-rates.rules'
import type { RateRules } from '../rates/payroll-rates.rules'

/** Band explanations for the rules that apply to the shown month. */
function hourlyBandRules(rates: RateRules) {
  const allowance = formatMinutes(rates.daytimeAllowanceMinutes)
  const restDay = premiumLabel(rates.hourlyRestDayPercent)
  const gps = rates.gps
  const gpsAllowance = formatMinutes(gps.allowanceMinutes)
  return [
    {
      title: 'დღის საათები',
      window: bandWindowLabel(rates.bands, 'daytime'),
      rate: premiumLabel(100),
      variant: 'outline' as const,
      note: `თუ დღის საათები განრიგს + ${allowance}-ს გადააჭარბებს, ჩანაწერი გადასამოწმებლად მოინიშნება.`,
    },
    {
      title: 'საღამოს საათები',
      window: bandWindowLabel(rates.bands, 'evening'),
      rate: premiumLabel(rates.eveningPercent),
      variant: 'secondary' as const,
      note: null,
    },
    {
      title: 'ღამის საათები',
      window: bandWindowLabel(rates.bands, 'night'),
      rate: premiumLabel(rates.nightPercent),
      variant: 'secondary' as const,
      note: null,
    },
    {
      title: 'დასვენების დღე',
      window: 'მთელი დღე',
      rate: restDay,
      variant: 'blue' as const,
      note: `დასვენების დღეს ყველა საათი ითვლება ${restDay}-ით. საღამოსა და ღამის დანამატი ზემოდან აღარ ემატება.`,
    },
    {
      title: 'GPS ობიექტზე მუშაობა',
      window: 'ცალკე მთვლელი',
      rate: `+${gpsAllowance}`,
      variant: 'purple' as const,
      note: `GPS ზონის დრო ცალკე ითვლება: დღე ${bandWindowLabel(gps.bands, 'daytime')} საბაზისო, საღამო ${bandWindowLabel(gps.bands, 'evening')} ${premiumLabel(gps.eveningPercent)}, ღამე ${bandWindowLabel(gps.bands, 'night')} ${premiumLabel(gps.nightPercent)}, დასვენების დღე ${premiumLabel(gps.restDayPercent)}. დამატებითი ${gpsAllowance} ემატება ერთხელ ზონაში ყოფნაზე. ერთმანეთზე გადაფარულ ზონებში ერთი და იგივე დრო მხოლოდ ერთხელ ანაზღაურდება. დადასტურებამდე თანხა ხელფასს არ ემატება, დადასტურებისას კი GPS დრო ჩაანაცვლებს იმავე დროის ღილაკით დასწრებას. ${formatMinutes(rates.gpsLongVisitMinutes)}-ზე გრძელი ვიზიტი გადასამოწმებლად მოინიშნება.`,
    },
  ]
}

export function AttendancePayrollRulesPopover({
  rates,
  className,
}: {
  /** Null until the month's data loads; the trigger stays disabled so no stale rule is shown. */
  rates: RateRules | null
  className?: string
}) {
  return (
    <Popover>
      <PopoverTrigger
        aria-label="გამოთვლის წესების ნახვა"
        title="გამოთვლის წესები"
        render={
          <Button
            type="button"
            variant="outline"
            depth="raised"
            disabled={!rates}
            className={
              className ??
              'h-control-md w-full rounded-full border-input bg-white px-3.5 font-normal dark:bg-input/30 md:ml-auto md:size-9 md:shrink-0 md:px-0'
            }
          />
        }
      >
        <IconInfoCircle className="size-4 shrink-0" aria-hidden="true" />
        <span className="md:sr-only">გამოთვლის წესები</span>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="max-h-[min(32rem,calc(var(--available-height,70dvh)-1rem))] w-[min(27rem,calc(100vw-2rem))] gap-3.5 overflow-y-auto overscroll-contain rounded-2xl p-4 shadow-popover"
      >
        <PopoverHeader>
          <PopoverTitle className="text-sm font-semibold">
            როგორ ითვლება ხელფასი
          </PopoverTitle>
          <PopoverDescription className="text-xs">
            დროის შუალედების, დასვენების დღეებისა და პერიოდების მოკლე
            განმარტება.
          </PopoverDescription>
        </PopoverHeader>

        {rates ? <RulesContent rates={rates} /> : null}
      </PopoverContent>
    </Popover>
  )
}

function RulesContent({ rates }: { rates: RateRules }) {
  return (
    <>
      <Separator />

      <section
        aria-label="საათობრივი ანაზღაურება"
        className="flex flex-col gap-2"
      >
        <h3 className="text-xs font-semibold text-foreground">
          საათობრივი ანაზღაურება
        </h3>
        <ul className="flex flex-col gap-1.5">
          {hourlyBandRules(rates).map((rule) => (
            <li
              key={rule.title}
              className="flex flex-col gap-0.5 rounded-lg border bg-muted/20 px-2.5 py-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                  <span className="text-xs font-medium text-foreground">
                    {rule.title}
                  </span>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {rule.window}
                  </span>
                </div>
                <Badge variant={rule.variant} className="tabular-nums">
                  {rule.rate}
                </Badge>
              </div>
              {rule.note ? (
                <p className="text-[11px] leading-snug text-muted-foreground">
                  {rule.note}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <Separator />

      <section
        aria-label="ფიქსირებული ხელფასი და დასვენების დღის ბონუსი"
        className="flex flex-col gap-2"
      >
        <h3 className="text-xs font-semibold text-foreground">
          ფიქსირებული ხელფასი და დასვენების დღის ბონუსი
        </h3>
        {rates.fixedRestDayBasis === 'hour' ? (
          <>
            <p className="rounded-lg bg-muted/40 px-2.5 py-2 text-xs font-medium text-foreground tabular-nums">
              ბონუსი = (თვის ხელფასი ÷ თვის განრიგის საათები) × ნამუშევარი
              საათები × {multiplierLabel(rates.fixedRestDayBonusPercent)}
            </p>
            <ul className="flex list-disc flex-col gap-1 pl-4 text-xs text-muted-foreground">
              <li>
                ბონუსი ითვლება მხოლოდ იმ თანამშრომელზე, ვისაც ეს ფუნქცია ჩართული
                აქვს.
              </li>
              <li>
                თანხა მხოლოდ შემოთავაზებაა და ჯამში არ შედის. ასანაზღაურებლად HR
                მას ბონუსად ან პრემიად ამატებს.
              </li>
            </ul>
          </>
        ) : (
          <>
            <p className="rounded-lg bg-muted/40 px-2.5 py-2 text-xs font-medium text-foreground tabular-nums">
              ბონუსი = (თვის ხელფასი ÷ სამუშაო დღეები) ×{' '}
              {multiplierLabel(rates.fixedRestDayBonusPercent)}
            </p>
            <ul className="flex list-disc flex-col gap-1 pl-4 text-xs text-muted-foreground">
              <li>
                ბონუსი ავტომატურად ითვლება მხოლოდ იმ თანამშრომელზე, ვისაც ეს
                ფუნქცია ჩართული აქვს.
              </li>
              <li>
                თუ დასვენების დღეს {formatMinutes(rates.shortRestDayMinutes)}
                -ზე ნაკლები იმუშავა ან თვე არასრულია, ჩანაწერი გადასამოწმებლად
                მოინიშნება.
              </li>
              <li>
                თანხა მხოლოდ შემოთავაზებაა და ჯამში არ შედის. ასანაზღაურებლად HR
                მას ბონუსად ან პრემიად ამატებს.
              </li>
            </ul>
          </>
        )}
      </section>

      <Separator />

      <section aria-label="პერიოდების ფილტრი" className="flex flex-col gap-1.5">
        <h3 className="text-xs font-semibold text-foreground">
          პერიოდების ფილტრი (1/2, 2/2 და კვირა)
        </h3>
        <ul className="flex list-disc flex-col gap-1.5 pl-4 text-xs text-muted-foreground">
          <li>
            <strong className="font-medium text-foreground">
              1/2 (1-დან 15 რიცხვამდე)
            </strong>{' '}
            და{' '}
            <strong className="font-medium text-foreground">
              2/2 (16 რიცხვიდან თვის ბოლომდე)
            </strong>
            : საათობრივი და GPS დარიცხვები ითვლება მხოლოდ არჩეული რიცხვების
            მიხედვით. ფიქსირებული თვის ხელფასი შუაზე იყოფა.
          </li>
          <li>
            <strong className="font-medium text-foreground">
              კვირის არჩევა
            </strong>
            : აჩვენებს ორშაბათიდან კვირამდე თითოეული დღის ნამუშევარ საათებსა და
            დღის დარიცხვას. ფიქსირებული თვის ხელფასი კვირებზე არ იყოფა.
          </li>
        </ul>
      </section>

      <p className="rounded-lg border bg-muted/20 px-2.5 py-2 text-[11px] leading-snug text-muted-foreground">
        ყვითლად მონიშნული ჩანაწერები („გადასამოწმებელია“) თანხას ავტომატურად არ
        აკლებს. თანხა მხოლოდ HR-ის ან ადმინისტრატორის გადაწყვეტილების შემდეგ
        შეიცვლება.
      </p>
    </>
  )
}
