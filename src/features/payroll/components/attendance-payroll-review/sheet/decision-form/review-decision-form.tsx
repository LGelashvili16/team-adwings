import { useForm } from '@tanstack/react-form'
import { IconDeviceFloppy } from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Spinner } from '#/components/ui/spinner'
import { Textarea } from '#/components/ui/textarea'
import type { PayrollAttendanceDecisionAction } from '#/db/schema/payroll/payroll-attendance.schema'
import {
  attendancePayrollActionSchema,
  attendancePayrollDecisionFormSchema,
} from '#/features/payroll/attendance-payroll.schemas'
import { gpsConflictActionDescriptions } from '#/features/payroll/attendance-payroll.presentation'
import type { AttendancePayrollItem } from '#/features/payroll/attendance-payroll.types'
import { salaryAmountInput } from '#/features/payroll/salary.schemas'
import {
  decisionPrefillSeconds,
  useAttendancePayrollDecision,
} from '../hooks/use-attendance-payroll-decision'
import {
  formatPayrollDuration,
  normalizePayrollDurationDraft,
} from '#/features/payroll/payroll-duration.rules'
import type {
  DecisionFormValues,
  ReviewDecisionTarget,
} from '../hooks/use-attendance-payroll-decision'
import {
  decisionActionLabels,
  itemMultiplierPercent,
} from '../item-card/review-item.presentation'
import { DEFAULT_PAYROLL_RATE_RULES } from '#/features/payroll/rates/payroll-rates.rules'
import { DecimalInputField } from '#/features/payroll/components/shared/decimal-input-field'
import { OverrideRecalculation } from './override-recalculation'

/** Missing scheduled days carry no money, so they can only be resolved. */
function allowedDecisionActions(
  item: AttendancePayrollItem,
): PayrollAttendanceDecisionAction[] {
  return item.itemKind === 'missing_scheduled_day'
    ? ['resolved']
    : ['approved', 'overridden', 'voided']
}

/** An undecided GPS conflict has no effective value yet, so the form starts from its calculation. */
function initialDecisionValues(
  item: AttendancePayrollItem,
  action: PayrollAttendanceDecisionAction,
): DecisionFormValues {
  const usesCalculation =
    item.itemKind === 'gps_conflict' && item.reviewStatus === 'needs_review'
  const amountMinor = usesCalculation
    ? item.calculatedAmountMinor
    : item.effectiveAmountMinor
  const seconds = decisionPrefillSeconds(item)
  return {
    action,
    overrideAmount: amountMinor !== null ? salaryAmountInput(amountMinor) : '',
    overrideHours: seconds !== null ? formatPayrollDuration(seconds) : '',
    note: item.note,
    reason: '',
  }
}

export function ReviewDecisionForm({
  target,
  item,
  onSaved,
  onPendingChange,
}: {
  target: ReviewDecisionTarget
  item: AttendancePayrollItem
  onSaved: () => void
  onPendingChange: (pending: boolean) => void
}) {
  const allowedActions = allowedDecisionActions(item)
  const actionLabels = decisionActionLabels(item)
  const isGpsConflict = item.itemKind === 'gps_conflict'
  const fieldId = (name: string) => `decision-${name}-${item.itemKey}`
  const { saveDecision, error, isSaving } = useAttendancePayrollDecision({
    target,
    item,
    onSaved,
    onPendingChange,
  })

  const form = useForm({
    defaultValues: initialDecisionValues(item, allowedActions[0]),
    validators: { onSubmit: attendancePayrollDecisionFormSchema },
    onSubmit: ({ value }) => saveDecision(value),
  })

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
      className="flex flex-col gap-3 rounded-xl border bg-muted/20 p-3.5"
    >
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <fieldset disabled={isSaving} className="flex flex-col gap-3">
        <FieldGroup className="gap-3">
          <form.Field name="action">
            {(field) => (
              <Field>
                <FieldLabel htmlFor={fieldId('action')}>
                  ქმედება <span aria-hidden="true">*</span>
                </FieldLabel>
                <Select
                  value={field.state.value}
                  onValueChange={(next) => {
                    const parsed = attendancePayrollActionSchema.safeParse(next)
                    if (parsed.success) field.handleChange(parsed.data)
                  }}
                >
                  <SelectTrigger id={fieldId('action')} className="w-full">
                    <SelectValue>{actionLabels[field.state.value]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {allowedActions.map((action) => (
                        <SelectItem key={action} value={action}>
                          {actionLabels[action]}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                {isGpsConflict ? (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {
                      gpsConflictActionDescriptions(
                        itemMultiplierPercent(
                          item,
                          DEFAULT_PAYROLL_RATE_RULES.gpsPercent,
                        ),
                      )[field.state.value]
                    }
                  </p>
                ) : null}
              </Field>
            )}
          </form.Field>

          <form.Subscribe selector={(state) => state.values.action}>
            {(action) =>
              action === 'overridden' ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <form.Field name="overrideAmount">
                    {(field) => (
                      <DecimalInputField
                        id={fieldId('amount')}
                        label="ახალი თანხა ლარში"
                        required
                        value={field.state.value}
                        isValid={field.state.meta.isValid}
                        errors={field.state.meta.errors}
                        onChange={field.handleChange}
                        onBlur={field.handleBlur}
                      />
                    )}
                  </form.Field>
                  <form.Field name="overrideHours">
                    {(field) => (
                      <DecimalInputField
                        id={fieldId('hours')}
                        label="შესწორებული საათები"
                        inputMode="numeric"
                        placeholder="სს:წწ"
                        value={field.state.value}
                        isValid={field.state.meta.isValid}
                        errors={field.state.meta.errors}
                        onChange={field.handleChange}
                        onBlur={() => {
                          field.handleChange(
                            normalizePayrollDurationDraft(field.state.value),
                          )
                          field.handleBlur()
                        }}
                      />
                    )}
                  </form.Field>
                  <form.Subscribe
                    selector={(state) =>
                      [
                        state.values.overrideHours,
                        state.values.overrideAmount,
                      ] as const
                    }
                  >
                    {([hours, amount]) => (
                      <OverrideRecalculation
                        item={item}
                        hours={hours}
                        amount={amount}
                        onApply={(next) =>
                          form.setFieldValue('overrideAmount', next)
                        }
                      />
                    )}
                  </form.Subscribe>
                </div>
              ) : null
            }
          </form.Subscribe>

          <form.Field name="reason">
            {(field) => (
              <Field data-invalid={!field.state.meta.isValid}>
                <FieldLabel htmlFor={fieldId('reason')}>
                  მიზეზი
                  <span className="font-normal text-muted-foreground">
                    (არასავალდებულო)
                  </span>
                </FieldLabel>
                <Textarea
                  id={fieldId('reason')}
                  className="min-h-14"
                  maxLength={500}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  aria-invalid={!field.state.meta.isValid}
                />
                <FieldError errors={field.state.meta.errors} />
              </Field>
            )}
          </form.Field>
        </FieldGroup>
        <div className="flex justify-end">
          <Button
            type="submit"
            size="sm"
            depth="raised"
            disabled={isSaving}
            aria-busy={isSaving}
          >
            {isSaving ? (
              <Spinner />
            ) : (
              <IconDeviceFloppy data-icon="inline-start" aria-hidden="true" />
            )}
            გადაწყვეტილების შენახვა
          </Button>
        </div>
      </fieldset>
    </form>
  )
}
