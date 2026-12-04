import { Field, FieldGroup, FieldLabel } from '#/components/ui/field'
import { Switch } from '#/components/ui/switch'
import { monthlySalaryLabels } from '#/features/payroll/monthly.rules'
import type { MonthlySource } from '#/features/payroll/monthly.types'
import { DecimalInputField } from '#/features/payroll/components/shared/decimal-input-field'
import type { MonthlyEntryFormApi } from '../use-monthly-entry-form'

/** Hours, base salary override and first-half payment inputs. */
export function SalaryFields({
  form,
  source,
  salaryPaid,
  isSaving,
  firstPaymentEnabled,
  canEditFirstPayment,
}: {
  form: MonthlyEntryFormApi
  source: MonthlySource
  /** A paid salary stage locks the base amount. */
  salaryPaid: boolean
  isSaving: boolean
  firstPaymentEnabled: boolean
  canEditFirstPayment: boolean
}) {
  return (
    <FieldGroup className="gap-group-gap rounded-2xl border bg-card p-4 shadow-card">
      {source.salary.kind === 'hourly' ? (
        <form.Field name="hours">
          {(field) => (
            <DecimalInputField
              id="monthly-hours"
              label="დადასტურებული საათები"
              required
              inputClassName=""
              description={
                firstPaymentEnabled
                  ? 'შეიყვანეთ თვის დასაწყისიდან დადასტურებული საათები. მეორე ნაწილის გამოთვლისას უკვე გაცემული თანხა გამოაკლდება.'
                  : 'შეიყვანეთ ბუღალტრის მიერ გადამოწმებული საათები.'
              }
              value={field.state.value}
              isValid={field.state.meta.isValid}
              errors={field.state.meta.errors}
              onChange={field.handleChange}
              onBlur={field.handleBlur}
            />
          )}
        </form.Field>
      ) : null}
      <form.Field name="manualBase">
        {(field) => (
          <Field orientation="horizontal">
            <FieldLabel htmlFor="monthly-manual">
              {source.requiresBaseConfirmation
                ? 'თვის ხელფასის დადასტურება'
                : 'თვის ხელფასის შეცვლა'}
            </FieldLabel>
            <Switch
              id="monthly-manual"
              checked={field.state.value}
              disabled={
                source.requiresBaseConfirmation || isSaving || salaryPaid
              }
              onCheckedChange={field.handleChange}
            />
          </Field>
        )}
      </form.Field>
      <form.Subscribe selector={(state) => state.values.manualBase}>
        {(manualBase) =>
          manualBase ? (
            <form.Field name="base">
              {(field) => (
                <DecimalInputField
                  id="monthly-base"
                  label={`${monthlySalaryLabels.all} ლარში`}
                  required
                  readOnly={salaryPaid}
                  inputClassName="font-medium tabular-nums"
                  value={field.state.value}
                  isValid={field.state.meta.isValid}
                  errors={field.state.meta.errors}
                  onChange={field.handleChange}
                  onBlur={field.handleBlur}
                />
              )}
            </form.Field>
          ) : null
        }
      </form.Subscribe>
      {canEditFirstPayment ? (
        <form.Field name="firstPayment">
          {(field) => (
            <DecimalInputField
              id="monthly-first-payment"
              label={`${monthlySalaryLabels.first} ლარში`}
              inputClassName=""
              description="ცარიელი ველის შემთხვევაში გაიცემა თვის ხელფასის ნახევარი."
              value={field.state.value}
              isValid={field.state.meta.isValid}
              errors={field.state.meta.errors}
              onChange={field.handleChange}
              onBlur={field.handleBlur}
            />
          )}
        </form.Field>
      ) : null}
    </FieldGroup>
  )
}
