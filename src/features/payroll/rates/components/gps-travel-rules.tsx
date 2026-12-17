import { Field, FieldDescription, FieldLabel } from '#/components/ui/field'
import { Switch } from '#/components/ui/switch'
import { cn } from '#/lib/utils'
import { formatMinutes } from '../payroll-rates.presentation'
import { RateNumberField } from './rate-number-field'
import type { PayrollRatesForm } from '../hooks/use-payroll-rates-form'
import type { RateRules } from '../payroll-rates.rules'

/**
 * Planned minutes of a sample 20 km drive inside Tbilisi and an 80 km drive outside it, by the
 * fallback formula used when no road route is known.
 */
function sampleLegMinutes(rules: RateRules['gpsTravel']) {
  const roadKm = (km: number) => (km * rules.roadFactorPercent) / 100
  return {
    city:
      Math.round((roadKm(20) / rules.citySpeedKmh) * 60) + rules.bufferMinutes,
    highway:
      Math.round((roadKm(80) / rules.highwaySpeedKmh) * 60) +
      rules.bufferMinutes,
  }
}

/**
 * Paid GPS travel (docs/gps/gps-travel-pay-tasks.md): a switch, then the speeds, buffer, road factor
 * and review threshold. The road route's drive time is used whenever it is known; the speeds and
 * road factor only plan a leg without one.
 */
export function GpsTravelRules({
  form,
  baseline,
}: {
  form: PayrollRatesForm
  baseline: RateRules
}) {
  return (
    <section aria-labelledby="rate-gps-travel-title" className="border-t">
      <div className="flex flex-col gap-1 px-5 pt-4">
        <h3 id="rate-gps-travel-title" className="text-sm font-semibold">
          გზაში გატარებული დრო
        </h3>
        <p className="text-caption text-muted-foreground">
          ოფისიდან სამუშაომდე, სამუშაოებს შორის და უკან. ანაზღაურდება ფაქტობრივი
          და დაგეგმილი დროიდან უმცირესი, ძირითადი საათობრივი განაკვეთით.
          დაგეგმილი დრო გზის მარშრუტიდან მოდის, მის გარეშე კი ქვემოთ მოცემული
          სიჩქარეებით ითვლება.
        </p>
      </div>
      <form.Field name="rules.gpsTravel.enabled">
        {(field) => (
          <div className="px-5 pt-4">
            <Field
              orientation="horizontal"
              className={cn(
                'rounded-lg border px-4 py-3 transition-colors duration-(--duration-normal)',
                field.state.value !== baseline.gpsTravel.enabled &&
                  'border-primary/50 bg-primary/5',
              )}
            >
              <div className="min-w-0 flex-1">
                <FieldLabel htmlFor="rate-gpsTravel-enabled">
                  გზის ანაზღაურება
                </FieldLabel>
                <FieldDescription>
                  {field.state.value
                    ? 'ჩართულია არჩეული თვიდან.'
                    : 'გამორთულია: გზა არ ანაზღაურდება.'}
                </FieldDescription>
              </div>
              <Switch
                id="rate-gpsTravel-enabled"
                checked={field.state.value}
                onCheckedChange={(checked) => field.handleChange(checked)}
              />
            </Field>
          </div>
        )}
      </form.Field>
      <form.Subscribe selector={(state) => state.values.rules.gpsTravel}>
        {(travel) => (
          <div className="grid gap-4 p-5 @lg:grid-cols-2 @4xl:grid-cols-3">
            <RateNumberField
              form={form}
              name="gpsTravel.citySpeedKmh"
              baseline={baseline.gpsTravel.citySpeedKmh}
              label="სიჩქარე თბილისში"
            />
            <RateNumberField
              form={form}
              name="gpsTravel.highwaySpeedKmh"
              baseline={baseline.gpsTravel.highwaySpeedKmh}
              label="სიჩქარე თბილისის გარეთ"
            />
            <RateNumberField
              form={form}
              name="gpsTravel.bufferMinutes"
              baseline={baseline.gpsTravel.bufferMinutes}
              label="დამატებითი წუთები მონაკვეთზე"
              description="ემატება ყოველ მონაკვეთს, მარშრუტითაც."
            />
            <RateNumberField
              form={form}
              name="gpsTravel.roadFactorPercent"
              baseline={baseline.gpsTravel.roadFactorPercent}
              label="გზის კოეფიციენტი"
              description="გზის სიგრძე სწორ ხაზთან შედარებით."
            />
            <RateNumberField
              form={form}
              name="gpsTravel.reviewThresholdMinutes"
              baseline={baseline.gpsTravel.reviewThresholdMinutes}
              label="გადამოწმების ზღვარი"
              description={
                Number.isFinite(travel.reviewThresholdMinutes)
                  ? `დაგეგმილზე ${formatMinutes(travel.reviewThresholdMinutes)}-ით მეტი გზა მოინიშნება.`
                  : undefined
              }
            />
            {[
              travel.citySpeedKmh,
              travel.highwaySpeedKmh,
              travel.roadFactorPercent,
            ].every((value) => Number.isFinite(value) && value > 0) &&
            Number.isFinite(travel.bufferMinutes) ? (
              <p className="text-caption text-muted-foreground tabular-nums @lg:col-span-2 @4xl:col-span-3">
                მარშრუტის გარეშე: თბილისში სწორი ხაზით 20 კმ დაიგეგმება{' '}
                {formatMinutes(sampleLegMinutes(travel).city)}, ქალაქგარეთ 80 კმ{' '}
                {formatMinutes(sampleLegMinutes(travel).highway)}.
              </p>
            ) : null}
          </div>
        )}
      </form.Subscribe>
    </section>
  )
}
