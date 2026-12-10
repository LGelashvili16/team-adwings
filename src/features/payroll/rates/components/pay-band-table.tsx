import { TimeInput } from '#/components/common/time-input'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import { cn } from '#/lib/utils'
import { bandNames } from '../payroll-rates.presentation'
import { bandWindowLabel } from '../payroll-rates.rules'
import { RateNumberField } from './rate-number-field'
import type { PayrollRatesForm } from '../hooks/use-payroll-rates-form'
import type { RateNumberField as RateField } from '../payroll-rates.presentation'
import type {
  HourlyBandName,
  RateBands,
  RateRules,
} from '../payroll-rates.rules'
import type { ReactNode } from 'react'

/** Which counter a band table belongs to: clock-in attendance or the separate GPS job counter. */
export type BandScope = 'clock' | 'gps'

/**
 * One column template for the heading row and every rule row, so the start times and
 * coefficients of both counters line up in the same columns. Below the container breakpoint
 * each row stacks and its fields show their own labels instead of the shared headings.
 */
const rowGrid =
  '@xl:grid-cols-[minmax(0,1fr)_minmax(0,9.5rem)_minmax(0,9.5rem)] @xl:items-start'
const fieldLabelClass = '@xl:sr-only'

const bandRows = [
  { band: 'daytime', start: 'daytimeStart', percent: null },
  { band: 'evening', start: 'eveningStart', percent: 'eveningPercent' },
  { band: 'night', start: 'nightStart', percent: 'nightPercent' },
] as const satisfies readonly {
  band: HourlyBandName
  start: keyof RateBands
  percent: 'eveningPercent' | 'nightPercent' | null
}[]

function percentField(
  scope: BandScope,
  percent: 'eveningPercent' | 'nightPercent',
): RateField {
  return scope === 'gps' ? `gps.${percent}` : percent
}

/** Column headings, shown once the card is wide enough for the three-column rows. */
export function PayBandHeadings() {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'text-caption hidden gap-3 border-b bg-muted/30 px-5 py-2 font-medium text-muted-foreground @xl:grid',
        rowGrid,
      )}
    >
      <span>მონაკვეთი</span>
      <span>დაწყება</span>
      <span>კოეფიციენტი</span>
    </div>
  )
}

/**
 * One rule row: name and time window, then an optional start field and the value field.
 * Each row is a named group so its repeated field labels are announced with the row name.
 */
export function PayRuleRow({
  id,
  title,
  window,
  start,
  value,
}: {
  id: string
  title: string
  window: string
  start?: ReactNode
  value: ReactNode
}) {
  return (
    <div
      role="group"
      aria-labelledby={`${id}-title`}
      className={cn('grid min-w-0 grid-cols-2 gap-3 px-5 py-3.5', rowGrid)}
    >
      <div className="col-span-2 flex min-w-0 flex-col gap-0.5 @xl:col-span-1 @xl:min-h-control-md @xl:justify-center">
        <h3 id={`${id}-title`} className="text-label">
          {title}
        </h3>
        <p className="text-caption tabular-nums text-muted-foreground">
          {window}
        </p>
      </div>
      {start ?? <div aria-hidden="true" className="hidden @xl:block" />}
      <div className="min-w-0">{value}</div>
    </div>
  )
}

/** The base rate is fixed at 100%, so its value cell is a quiet read-only token, not an input. */
function BaseRateValue() {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <span className={cn('text-label', fieldLabelClass)}>კოეფიციენტი</span>
      <span className="flex h-control-md items-center rounded-lg border border-dashed px-3 text-sm whitespace-nowrap text-muted-foreground">
        საბაზისო
      </span>
    </div>
  )
}

function BandStartField({
  form,
  baseline,
  scope,
  band,
  start,
}: {
  form: PayrollRatesForm
  baseline: RateBands
  scope: BandScope
  band: HourlyBandName
  start: keyof RateBands
}) {
  const id = `rate-${scope}-band-${band}`
  return (
    <form.Field
      name={
        scope === 'gps' ? `rules.gps.bands.${start}` : `rules.bands.${start}`
      }
    >
      {(field) => {
        const invalid = !field.state.meta.isValid
        const changed = field.state.value !== baseline[start]
        const describedBy =
          [
            changed ? `${id}-help` : undefined,
            invalid ? `${id}-error` : undefined,
          ]
            .filter(Boolean)
            .join(' ') || undefined
        return (
          <Field data-invalid={invalid} className="min-w-0 gap-2">
            <FieldLabel htmlFor={id} className={fieldLabelClass}>
              დაწყება <span aria-hidden="true">*</span>
            </FieldLabel>
            <TimeInput
              id={id}
              required
              className={cn(
                'tabular-nums transition-colors duration-(--duration-normal)',
                changed && !invalid && 'border-primary/50 bg-primary/5',
              )}
              value={field.state.value}
              onChange={field.handleChange}
              onBlur={field.handleBlur}
              aria-invalid={invalid}
              aria-describedby={describedBy}
            />
            {changed ? (
              <p
                id={`${id}-help`}
                className="text-caption tabular-nums text-muted-foreground"
              >
                ამჟამად: {baseline[start]}
              </p>
            ) : null}
            <FieldError id={`${id}-error`} errors={field.state.meta.errors} />
          </Field>
        )
      }}
    </form.Field>
  )
}

/**
 * The day parts of one counter plus its rest-day premium. The bands run in order and cover the
 * whole day: each ends where the next starts. Daytime is always the base rate.
 */
export function PayBandRows({
  form,
  baseline,
  scope,
}: {
  form: PayrollRatesForm
  baseline: RateRules
  scope: BandScope
}) {
  const gps = scope === 'gps'
  const baselineBands = gps ? baseline.gps.bands : baseline.bands
  return (
    <form.Subscribe
      selector={(state) =>
        gps ? state.values.rules.gps.bands : state.values.rules.bands
      }
    >
      {(current) => (
        <div className="divide-y">
          {bandRows.map(({ band, start, percent }) => (
            <PayRuleRow
              key={band}
              id={`rate-${scope}-row-${band}`}
              title={bandNames[band]}
              window={bandWindowLabel(current, band)}
              start={
                <BandStartField
                  form={form}
                  baseline={baselineBands}
                  scope={scope}
                  band={band}
                  start={start}
                />
              }
              value={
                percent ? (
                  <RateNumberField
                    form={form}
                    name={percentField(scope, percent)}
                    baseline={gps ? baseline.gps[percent] : baseline[percent]}
                    label="კოეფიციენტი"
                    labelClassName={fieldLabelClass}
                  />
                ) : (
                  <BaseRateValue />
                )
              }
            />
          ))}
          <PayRuleRow
            id={`rate-${scope}-row-rest-day`}
            title="დასვენების დღე"
            window="მთელი დღე, ერთი კოეფიციენტით"
            value={
              <RateNumberField
                form={form}
                name={gps ? 'gps.restDayPercent' : 'hourlyRestDayPercent'}
                baseline={
                  gps
                    ? baseline.gps.restDayPercent
                    : baseline.hourlyRestDayPercent
                }
                label="კოეფიციენტი"
                labelClassName={fieldLabelClass}
              />
            }
          />
        </div>
      )}
    </form.Subscribe>
  )
}
