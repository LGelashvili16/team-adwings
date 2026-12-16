import { formatMinutes } from '../payroll-rates.presentation'
import { FixedRestDayBasisField } from './fixed-rest-day-basis-field'
import { GpsTravelRules } from './gps-travel-rules'
import { PayBandHeadings, PayBandRows, PayRuleRow } from './pay-band-table'
import { RateNumberField } from './rate-number-field'
import type { PayrollRatesForm } from '../hooks/use-payroll-rates-form'
import type { RateRules } from '../payroll-rates.rules'
import type { ReactNode } from 'react'

type RulePanelProps = { form: PayrollRatesForm; baseline: RateRules }

/** One line naming who the group affects, so the short tab label is never ambiguous. */
function PanelScope({ children }: { children: ReactNode }) {
  return (
    <p className="text-caption border-b px-5 py-3 text-muted-foreground">
      {children}
    </p>
  )
}

export function ClockRulesPanel({ form, baseline }: RulePanelProps) {
  return (
    <>
      <PanelScope>
        ღილაკით აღრიცხული დრო, საათობრივი ხელფასის თანამშრომლებისთვის. საღამოს
        და ღამის საათები და დანამატები ფიქსირებული ხელფასის დანამატსაც
        განსაზღვრავს.
      </PanelScope>
      <PayBandHeadings />
      <PayBandRows form={form} baseline={baseline} scope="clock" />
    </>
  )
}

/**
 * The GPS job counter has its own day parts and premiums. Approved GPS time replaces clock-in
 * time for the same hours, so the panel says so beside the rules that price it.
 */
export function GpsRulesPanel({ form, baseline }: RulePanelProps) {
  return (
    <>
      <PanelScope>
        GPS ზონის დრო ცალკე ითვლება. დადასტურებისას ის ჩაანაცვლებს იმავე დროის
        ღილაკით დასწრებას, დანარჩენი კი ხელფასს დაემატება.
      </PanelScope>
      <PayBandHeadings />
      <PayBandRows form={form} baseline={baseline} scope="gps" />
      <div className="border-t">
        <PayRuleRow
          id="rate-gps-row-allowance"
          title="დამატებითი დრო"
          window="ერთხელ ზონაში ყოფნაზე, ზონიდან გასვლისას"
          value={
            <RateNumberField
              form={form}
              name="gps.allowanceMinutes"
              baseline={baseline.gps.allowanceMinutes}
              label="დამატებითი დრო"
              labelClassName="@xl:sr-only"
            />
          }
        />
      </div>
      <GpsTravelRules form={form} baseline={baseline} />
    </>
  )
}

export function FixedSalaryRulesPanel({ form, baseline }: RulePanelProps) {
  return (
    <>
      <PanelScope>
        ფიქსირებული ხელფასის თანამშრომლების ბონუსი დასვენების დღეს ნამუშევარზე,
        ზეგანაკვეთურ სამუშაოზე და სამუშაო დღის საღამოს და ღამის საათებზე.
        დანამატი ითვლება ღილაკით დასწრების საღამოს და ღამის წესებით, მხოლოდ
        პროცენტის ზედმეტი ნაწილით. თანხები მხოლოდ შემოთავაზებაა: ხელფასს ემატება
        მაშინ, როცა HR მას ბონუსად ან პრემიად დაამატებს.
      </PanelScope>
      <div className="grid gap-4 p-5 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] @3xl:items-start">
        <FixedRestDayBasisField
          form={form}
          baseline={baseline.fixedRestDayBasis}
        />
        <form.Subscribe
          selector={(state) => state.values.rules.fixedRestDayBasis}
        >
          {(basis) => (
            <div className="min-w-0 @lg:max-w-xs">
              <RateNumberField
                form={form}
                name="fixedRestDayBonusPercent"
                baseline={baseline.fixedRestDayBonusPercent}
                label="ბონუსის კოეფიციენტი"
                description={
                  basis === 'hour'
                    ? 'საათობრივი განაკვეთის პროცენტი.'
                    : 'დღიური განაკვეთის პროცენტი.'
                }
              />
            </div>
          )}
        </form.Subscribe>
        <div className="min-w-0 @lg:max-w-xs">
          <RateNumberField
            form={form}
            name="fixedOvertimePercent"
            baseline={baseline.fixedOvertimePercent}
            label="ზეგანაკვეთური სამუშაოს კოეფიციენტი"
            description="საათობრივი ეკვივალენტის პროცენტი განრიგზე 15 წუთზე მეტ დროზე. 100% ნიშნავს ჩვეულებრივ საათს."
          />
        </div>
      </div>
    </>
  )
}

export function ReviewLimitsPanel({ form, baseline }: RulePanelProps) {
  return (
    <>
      <PanelScope>
        ზღვრები ანაზღაურებას არ ცვლის, მხოლოდ HR-ის გადამოწმებისთვის ნიშნავს
        დროს.
      </PanelScope>
      <form.Subscribe
        selector={(state) => ({
          daytime: state.values.rules.daytimeAllowanceMinutes,
          short: state.values.rules.shortRestDayMinutes,
          longVisit: state.values.rules.gpsLongVisitMinutes,
        })}
      >
        {({ daytime, short, longVisit }) => (
          <div className="grid gap-4 p-5 @lg:grid-cols-2 @4xl:grid-cols-3">
            <RateNumberField
              form={form}
              name="daytimeAllowanceMinutes"
              baseline={baseline.daytimeAllowanceMinutes}
              description={
                Number.isFinite(daytime)
                  ? `განრიგს + ${formatMinutes(daytime)} ზემოთ საათები გადასამოწმებლად მოინიშნება.`
                  : undefined
              }
            />
            <RateNumberField
              form={form}
              name="shortRestDayMinutes"
              baseline={baseline.shortRestDayMinutes}
              description={
                Number.isFinite(short)
                  ? `${formatMinutes(short)}-ზე მოკლე დასვენების დღის ცვლა გადასამოწმებლად მოინიშნება.`
                  : undefined
              }
            />
            <RateNumberField
              form={form}
              name="gpsLongVisitMinutes"
              baseline={baseline.gpsLongVisitMinutes}
              description={
                Number.isFinite(longVisit)
                  ? `${formatMinutes(longVisit)}-ზე გრძელი GPS ვიზიტი, მაგალითად ობიექტზე დარჩენილი ტრეკერით, გადასამოწმებლად მოინიშნება.`
                  : undefined
              }
            />
          </div>
        )}
      </form.Subscribe>
    </>
  )
}
