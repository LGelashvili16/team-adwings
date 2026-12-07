import {
  IconAlertCircle,
  IconCalendarMonth,
  IconDeviceFloppy,
} from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Spinner } from '#/components/ui/spinner'
import { Textarea } from '#/components/ui/textarea'
import { formatGeorgianMonth } from '#/lib/date-format'
import { nextMonth } from '../payroll-rates.rules'
import { RateChangePreview } from './rate-change-preview'
import type { PayrollRatesForm } from '../hooks/use-payroll-rates-form'
import type { RateRules } from '../payroll-rates.rules'

const selectableMonths = 13

function monthOptions(earliestMonth: string) {
  const months = [earliestMonth]
  while (months.length < selectableMonths)
    months.push(nextMonth(months[months.length - 1]))
  return months
}

/** Start month, reason, a preview of exactly what changes, and the single save action. */
export function RateChangeCard({
  form,
  baseline,
  earliestMonth,
  currentMonth,
  hourlyEmployeeCount,
  error,
}: {
  form: PayrollRatesForm
  baseline: RateRules
  earliestMonth: string
  currentMonth: string
  hourlyEmployeeCount: number
  error: string
}) {
  const months = monthOptions(earliestMonth)
  return (
    <Card className="min-w-0 gap-0 rounded-2xl shadow-card [--card-spacing:--spacing(5)]">
      <CardHeader className="border-b border-border/60">
        <CardTitle className="text-card-title flex items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <IconCalendarMonth className="size-icon-lg" aria-hidden="true" />
          </span>
          <h2>ცვლილების შენახვა</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 py-5">
        <form.Field name="effectiveMonth">
          {(field) => (
            <Field data-invalid={!field.state.meta.isValid}>
              <FieldLabel htmlFor="rate-effective-month">
                მოქმედებს თვიდან <span aria-hidden="true">*</span>
              </FieldLabel>
              <Select
                value={field.state.value}
                onValueChange={(value) => {
                  if (typeof value === 'string') field.handleChange(value)
                }}
              >
                <SelectTrigger
                  id="rate-effective-month"
                  className="w-full"
                  aria-invalid={!field.state.meta.isValid}
                  aria-describedby={
                    field.state.meta.isValid
                      ? undefined
                      : 'rate-effective-month-error'
                  }
                >
                  <SelectValue>
                    {formatGeorgianMonth(field.state.value)}
                    {field.state.value === currentMonth ? ' (მიმდინარე)' : ''}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {months.map((month) => (
                    <SelectItem key={month} value={month}>
                      {formatGeorgianMonth(month)}
                      {month === currentMonth ? ' (მიმდინარე)' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError
                id="rate-effective-month-error"
                errors={field.state.meta.errors}
              />
            </Field>
          )}
        </form.Field>
        <RateChangePreview
          form={form}
          baseline={baseline}
          currentMonth={currentMonth}
          hourlyEmployeeCount={hourlyEmployeeCount}
        />
        <form.Field name="reason">
          {(field) => {
            const invalid = !field.state.meta.isValid
            return (
              <Field data-invalid={invalid}>
                <FieldLabel htmlFor="rate-reason">
                  ცვლილების მიზეზი
                  <span className="font-normal text-muted-foreground">
                    (არასავალდებულო)
                  </span>
                </FieldLabel>
                <Textarea
                  id="rate-reason"
                  rows={3}
                  maxLength={500}
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.target.value)}
                  onBlur={field.handleBlur}
                  aria-invalid={invalid}
                  aria-describedby={invalid ? 'rate-reason-error' : undefined}
                />
                <FieldError
                  id="rate-reason-error"
                  errors={field.state.meta.errors}
                />
              </Field>
            )
          }}
        </form.Field>
      </CardContent>
      <CardFooter className="flex-col items-end gap-3 bg-muted/20">
        {error ? (
          <Alert variant="destructive" className="self-stretch">
            <IconAlertCircle aria-hidden="true" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(pending) => (
            <Button
              type="submit"
              depth="raised"
              disabled={pending}
              aria-busy={pending}
            >
              {pending ? (
                <Spinner data-icon="inline-start" aria-hidden="true" />
              ) : (
                <IconDeviceFloppy data-icon="inline-start" aria-hidden="true" />
              )}
              შენახვა
            </Button>
          )}
        </form.Subscribe>
      </CardFooter>
    </Card>
  )
}
