import { useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { attendancePayrollKey } from '../../attendance-payroll.queries'
import { monthlyKey } from '../../monthly.queries'
import { updatePayrollRates } from '../payroll-rates.functions'
import { payrollRatesKey } from '../payroll-rates.queries'
import { nextMonth, resolveRateRulesForMonth } from '../payroll-rates.rules'
import { payrollRatesFormSchema } from '../payroll-rates.schemas'
import type { RateVersionPoint } from '../payroll-rates.rules'
import type { PayrollRatesFormValues } from '../payroll-rates.schemas'
import type { PayrollRatesView } from '../payroll-rates.types'

export const payrollRatesFormId = 'payroll-rates-form'

/** Saved changes as a timeline, so the form can show what applies to any start month. */
export function viewTimeline(view: PayrollRatesView): RateVersionPoint[] {
  const points: RateVersionPoint[] = view.scheduled.map(
    ({ version, effectiveMonth, rules }) => ({
      version,
      effectiveMonth,
      rules,
    }),
  )
  if (view.current.version !== null && view.current.effectiveMonth)
    points.push({
      version: view.current.version,
      effectiveMonth: view.current.effectiveMonth,
      rules: view.current.rules,
    })
  return points
}

function initialValues(view: PayrollRatesView): PayrollRatesFormValues {
  // Next month by default: a change mid-month would mix two rate sets in one payslip.
  const effectiveMonth = nextMonth(view.currentMonth)
  return {
    effectiveMonth,
    rules: resolveRateRulesForMonth(viewTimeline(view), effectiveMonth).rules,
    reason: '',
  }
}

/**
 * `revealField` lets a tabbed editor show the panel that holds an invalid field before it is
 * focused; a hidden field cannot receive focus.
 */
export function usePayrollRatesForm(
  actorId: string,
  view: PayrollRatesView,
  revealField?: (field: HTMLElement) => void,
) {
  const client = useQueryClient()
  const [defaults] = useState(() => initialValues(view))
  const [error, setError] = useState('')
  const mutation = useMutation({
    mutationFn: (value: PayrollRatesFormValues) =>
      updatePayrollRates({
        data: { ...value, expectedVersion: view.latestVersion },
      }),
    retry: false,
  })
  const form = useForm({
    defaultValues: defaults,
    validators: { onSubmit: payrollRatesFormSchema },
    onSubmit: async ({ value }) => {
      setError('')
      try {
        const result = await mutation.mutateAsync(value)
        if (!result.ok) {
          setError(result.message)
          toast.error(result.message)
          return
        }
        form.reset({ ...value, reason: '' })
        await Promise.all([
          client.invalidateQueries({ queryKey: payrollRatesKey }),
          client.invalidateQueries({ queryKey: monthlyKey(actorId) }),
          client.invalidateQueries({ queryKey: attendancePayrollKey(actorId) }),
        ])
        toast.success('ანაზღაურების წესები შენახულია.')
      } catch {
        const message =
          'წესები ვერ შეინახა. გადაამოწმეთ წვდომა და სცადეთ ხელახლა.'
        setError(message)
        toast.error(message)
      }
    },
    onSubmitInvalid: () =>
      requestAnimationFrame(() => {
        const field = document
          .getElementById(payrollRatesFormId)
          ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        if (!field) return
        revealField?.(field)
        // Wait one more frame so a newly shown panel is visible before focusing.
        requestAnimationFrame(() => field.focus())
      }),
  })
  return { form, error }
}

export type PayrollRatesForm = ReturnType<typeof usePayrollRatesForm>['form']
