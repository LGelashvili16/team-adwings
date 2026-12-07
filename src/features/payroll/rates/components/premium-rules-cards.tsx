import {
  IconAlertTriangle,
  IconCalendarEvent,
  IconMapPin,
} from '@tabler/icons-react'
import { formatMinutes } from '../payroll-rates.presentation'
import { FixedRestDayBasisField } from './fixed-rest-day-basis-field'
import { RateNumberField } from './rate-number-field'
import { RulesCard } from './rules-card'
import type { PayrollRatesForm } from '../hooks/use-payroll-rates-form'
import type { RateRules } from '../payroll-rates.rules'

const gridClass = 'grid gap-4 p-4 sm:p-5 @lg:grid-cols-2'

export function RestDayRulesCard({
  form,
  baseline,
}: {
  form: PayrollRatesForm
  baseline: RateRules
}) {
  return (
    <RulesCard icon={IconCalendarEvent} title="დასვენების დღე">
      <div className={gridClass}>
        <RateNumberField
          form={form}
          name="hourlyRestDayPercent"
          baseline={baseline.hourlyRestDayPercent}
          label="საათობრივი ანაზღაურება"
          description="ერთი კოეფიციენტი დასვენების დღის ყველა საათზე."
        />
        <form.Subscribe
          selector={(state) => state.values.rules.fixedRestDayBasis}
        >
          {(basis) => (
            <RateNumberField
              form={form}
              name="fixedRestDayBonusPercent"
              baseline={baseline.fixedRestDayBonusPercent}
              label="ფიქსირებული ხელფასის ბონუსი"
              description={
                basis === 'hour'
                  ? 'საათობრივი განაკვეთის პროცენტი.'
                  : 'დღიური განაკვეთის პროცენტი.'
              }
            />
          )}
        </form.Subscribe>
        <FixedRestDayBasisField
          form={form}
          baseline={baseline.fixedRestDayBasis}
        />
      </div>
    </RulesCard>
  )
}

export function GpsRulesCard({
  form,
  baseline,
}: {
  form: PayrollRatesForm
  baseline: RateRules
}) {
  return (
    <RulesCard icon={IconMapPin} title="GPS სამუშაოები">
      <div className={gridClass}>
        <RateNumberField
          form={form}
          name="gpsPercent"
          baseline={baseline.gpsPercent}
          label="კოეფიციენტი"
        />
        <RateNumberField
          form={form}
          name="gpsAllowanceMinutes"
          baseline={baseline.gpsAllowanceMinutes}
          label="დამატებითი დრო"
          description="ერთხელ სამუშაოზე დღეში."
        />
      </div>
    </RulesCard>
  )
}

export function ReviewLimitsCard({
  form,
  baseline,
}: {
  form: PayrollRatesForm
  baseline: RateRules
}) {
  return (
    <RulesCard icon={IconAlertTriangle} title="გადამოწმების ზღვრები">
      <form.Subscribe
        selector={(state) => ({
          daytime: state.values.rules.daytimeAllowanceMinutes,
          short: state.values.rules.shortRestDayMinutes,
        })}
      >
        {({ daytime, short }) => (
          <div className={gridClass}>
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
          </div>
        )}
      </form.Subscribe>
    </RulesCard>
  )
}
