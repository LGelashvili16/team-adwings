import {
  IconGift,
  IconPlus,
  IconReceiptOff,
  IconReceiptRefund,
  IconStar,
} from '@tabler/icons-react'
import type { Icon } from '@tabler/icons-react'
import { cn } from 'cn'
import { Button } from '#/components/ui/button'
import { FieldError } from '#/components/ui/field'
import {
  monthlyAdjustmentColumns,
  monthlyAdjustmentLabels,
} from '#/features/payroll/monthly.rules'
import { monthlyAdjustmentKinds } from '#/features/payroll/monthly.schemas'
import type { MonthlyAdjustment } from '#/features/payroll/monthly.schemas'
import { formatSalary } from '#/features/payroll/salary.presentation'
import {
  newAdjustmentLine,
  summarizeAdjustmentDrafts,
} from './adjustments-form.rules'
import { AdjustmentRow, adjustmentRowGrid } from './adjustment-row'
import type { AdjustmentsFormApi } from './use-adjustments-form'

/** The server accepts at most this many adjustments per month. */
const MAX_ADJUSTMENTS = 20

type AdjustmentKind = MonthlyAdjustment['kind']

/** Same icons as the employee's own salary tiles, so each kind reads the same everywhere. */
export const adjustmentKindIcons: Record<AdjustmentKind, Icon> = {
  bonus: IconGift,
  premium: IconStar,
  compensation: IconReceiptRefund,
  fine: IconReceiptOff,
}

/** Plural section titles, matching the adjustments table's column headings. */
function kindTitle(kind: AdjustmentKind) {
  return (
    monthlyAdjustmentColumns.find(([key]) => key === `${kind}Minor`)?.[1] ??
    monthlyAdjustmentLabels[kind]
  )
}

export function signedAmount(kind: AdjustmentKind, amountMinor: number) {
  const sign = amountMinor > 0 ? (kind === 'fine' ? '-' : '+') : ''
  return `${sign}${formatSalary({ amountMinor })}`
}

/**
 * The month's lines grouped by kind. Every kind stays visible with its own add button and
 * subtotal, so nothing is hidden behind a tab and the net effect on pay is always in view.
 */
export function AdjustmentList({
  form,
  month,
  today,
  isSaving,
}: {
  form: AdjustmentsFormApi
  month: string
  today: string
  isSaving: boolean
}) {
  return (
    <form.Field name="adjustments" mode="array">
      {(field) => {
        const lines = field.state.value
        const full = lines.length >= MAX_ADJUSTMENTS
        return (
          // Amount edits change nested fields only, so totals subscribe to the values directly.
          <form.Subscribe selector={(state) => state.values.adjustments}>
            {(values) => {
              const summary = summarizeAdjustmentDrafts(values)
              return (
                <div className="flex flex-col gap-3">
                  {monthlyAdjustmentKinds.map((kind) => {
                    const KindIcon = adjustmentKindIcons[kind]
                    const title = kindTitle(kind)
                    const { count, amountMinor } = summary.byKind[kind]
                    const headingId = `adjustment-section-${kind}`
                    const indexes = lines.flatMap((line, index) =>
                      line.kind === kind ? [index] : [],
                    )
                    return (
                      <section
                        key={kind}
                        aria-labelledby={headingId}
                        className="flex flex-col gap-3 rounded-2xl border bg-card p-3 shadow-card sm:p-3.5"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground sm:size-8">
                            <KindIcon
                              className="size-icon-sm sm:size-icon-md"
                              aria-hidden="true"
                            />
                          </span>
                          <div className="flex min-w-0 flex-1 items-baseline gap-2">
                            <h3 id={headingId} className="truncate text-label">
                              {title}
                            </h3>
                            {count > 0 ? (
                              <span className="text-caption tabular-nums">
                                {count}
                              </span>
                            ) : null}
                          </div>
                          {count > 0 ? (
                            <span
                              className={cn(
                                'shrink-0 text-label whitespace-nowrap tabular-nums',
                                kind === 'fine' && amountMinor > 0
                                  ? 'text-badge-red-foreground'
                                  : 'text-foreground',
                              )}
                            >
                              {signedAmount(kind, amountMinor)}
                            </span>
                          ) : null}
                          <Button
                            type="button"
                            variant="outline"
                            depth="raised"
                            size="sm"
                            // Icon-only on phones so the title and subtotal keep their room; the leading-icon
                            // padding is cleared there too, or the icon sits off centre.
                            className="shrink-0 max-sm:size-8 max-sm:px-0 max-sm:has-data-[icon=inline-start]:pl-0"
                            aria-label={`${monthlyAdjustmentLabels[kind]}: დამატება`}
                            disabled={full || isSaving}
                            onClick={() =>
                              field.pushValue(
                                newAdjustmentLine(kind, month, today),
                              )
                            }
                          >
                            <IconPlus
                              data-icon="inline-start"
                              aria-hidden="true"
                            />
                            <span className="max-sm:hidden">დამატება</span>
                          </Button>
                        </div>
                        {indexes.length > 0 ? (
                          <div className="flex flex-col gap-2 border-t pt-3">
                            <div
                              aria-hidden="true"
                              className={cn(
                                'hidden gap-x-2 text-caption sm:grid',
                                adjustmentRowGrid,
                              )}
                            >
                              <span>თარიღი</span>
                              <span>თანხა</span>
                              <span>შენიშვნა</span>
                            </div>
                            <div className="flex flex-col gap-3 sm:gap-2">
                              {indexes.map((index, position) => (
                                // Lines have no stable id; TanStack Form addresses them by index.
                                <AdjustmentRow
                                  key={index}
                                  form={form}
                                  month={month}
                                  index={index}
                                  label={`${monthlyAdjustmentLabels[kind]} ${position + 1}`}
                                  onRemove={() => field.removeValue(index)}
                                />
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </section>
                    )
                  })}
                  <div className="flex items-center justify-between gap-3 px-1 pt-1">
                    <span className="text-body text-muted-foreground">
                      ხელფასზე ჯამური გავლენა
                    </span>
                    <strong
                      className={cn(
                        'text-label font-semibold tabular-nums',
                        summary.netMinor < 0 && 'text-badge-red-foreground',
                      )}
                    >
                      {`${summary.netMinor < 0 ? '-' : summary.netMinor > 0 ? '+' : ''}${formatSalary({ amountMinor: Math.abs(summary.netMinor) })}`}
                    </strong>
                  </div>
                  {full ? (
                    <p className="px-1 text-caption">
                      ერთ თვეში მაქსიმუმ {MAX_ADJUSTMENTS} ჩანაწერია
                      შესაძლებელი.
                    </p>
                  ) : null}
                  <FieldError errors={field.state.meta.errors} />
                </div>
              )
            }}
          </form.Subscribe>
        )
      }}
    </form.Field>
  )
}
