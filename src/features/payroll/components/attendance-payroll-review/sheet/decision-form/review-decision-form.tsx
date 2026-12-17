import { useForm } from '@tanstack/react-form'
import { IconDeviceFloppy } from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import {
  Field,
  FieldDescription,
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
  conversionLineKindSchema,
} from '#/features/payroll/attendance-payroll.schemas'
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
import { DecimalInputField } from '#/features/payroll/components/shared/decimal-input-field'
import { OverrideRecalculation } from './override-recalculation'
import {
  allowedDecisionActions,
  conversionLineNote,
  decisionActionLabel,
} from './decision-actions'

const lineKindLabels = { bonus: 'ბონუსი', premium: 'პრემია' } as const

function initialDecisionValues(
  item: AttendancePayrollItem,
  action: PayrollAttendanceDecisionAction,
): DecisionFormValues {
  // A conversion starts from the suggested amount; other actions from what the item counts now.
  const amountMinor =
    action === 'converted'
      ? item.calculatedAmountMinor
      : item.effectiveAmountMinor
  const seconds = decisionPrefillSeconds(item)
  return {
    action,
    overrideAmount: amountMinor !== null ? salaryAmountInput(amountMinor) : '',
    overrideHours: seconds !== null ? formatPayrollDuration(seconds) : '',
    note: action === 'converted' ? conversionLineNote(item) : item.note,
    lineKind: 'bonus',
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
  const isGpsItem =
    item.itemKind === 'gps_job_earning' || item.itemKind === 'gps_travel'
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
                    <SelectValue>
                      {decisionActionLabel(item, field.state.value)}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {allowedActions.map((action) => (
                        <SelectItem key={action} value={action}>
                          {decisionActionLabel(item, action)}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                {isGpsItem ? (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {item.itemKind === 'gps_travel'
                      ? 'დადასტურებისას GPS გზის დრო ჩაანაცვლებს იმავე დროის ღილაკით დასწრებას, დანარჩენი კი ხელფასს დაემატება. გაუქმებული გზა ხელფასში არ ითვლება.'
                      : 'დადასტურებისას GPS დრო ჩაანაცვლებს იმავე დროის ღილაკით დასწრებას, დანარჩენი კი ხელფასს დაემატება. გაუქმებული GPS ხელფასში არ ითვლება.'}
                  </p>
                ) : null}
              </Field>
            )}
          </form.Field>

          <form.Subscribe selector={(state) => state.values.action}>
            {(action) =>
              action === 'converted' ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <form.Field name="lineKind">
                    {(field) => (
                      <Field>
                        <FieldLabel htmlFor={fieldId('line-kind')}>
                          ჩანაწერის ტიპი <span aria-hidden="true">*</span>
                        </FieldLabel>
                        <Select
                          value={field.state.value}
                          onValueChange={(next) => {
                            const parsed =
                              conversionLineKindSchema.safeParse(next)
                            if (parsed.success) field.handleChange(parsed.data)
                          }}
                        >
                          <SelectTrigger
                            id={fieldId('line-kind')}
                            className="w-full"
                          >
                            <SelectValue>
                              {lineKindLabels[field.state.value]}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              <SelectItem value="bonus">ბონუსი</SelectItem>
                              <SelectItem value="premium">პრემია</SelectItem>
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </Field>
                    )}
                  </form.Field>
                  <form.Field name="overrideAmount">
                    {(field) => (
                      <DecimalInputField
                        id={fieldId('line-amount')}
                        label="თანხა ლარში"
                        required
                        value={field.state.value}
                        isValid={field.state.meta.isValid}
                        errors={field.state.meta.errors}
                        onChange={field.handleChange}
                        onBlur={field.handleBlur}
                      />
                    )}
                  </form.Field>
                  <form.Field name="note">
                    {(field) => (
                      <Field
                        className="sm:col-span-2"
                        data-invalid={!field.state.meta.isValid}
                      >
                        <FieldLabel htmlFor={fieldId('line-note')}>
                          შენიშვნა
                        </FieldLabel>
                        <Textarea
                          id={fieldId('line-note')}
                          className="min-h-14"
                          maxLength={500}
                          value={field.state.value}
                          onBlur={field.handleBlur}
                          onChange={(event) =>
                            field.handleChange(event.target.value)
                          }
                          aria-invalid={!field.state.meta.isValid}
                        />
                        <FieldDescription>
                          ჩანაწერი დაემატება ბონუსების, პრემიებისა და ჯარიმების
                          სიას ამ დღის თარიღით. თანამშრომელი ხედავს მხოლოდ
                          ბონუსების ან პრემიების ჯამს.
                        </FieldDescription>
                        <FieldError errors={field.state.meta.errors} />
                      </Field>
                    )}
                  </form.Field>
                </div>
              ) : action === 'overridden' ? (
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
