import { useRef, useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  setMonthlyAdjustments,
  setMonthlyEmployee,
} from '#/features/payroll/monthly.functions'
import { monthlyKey } from '#/features/payroll/monthly.queries'
import type {
  MonthlyDetail,
  MonthlySource,
} from '#/features/payroll/monthly.types'
import {
  buildMonthlyAdjustmentsRequest,
  buildMonthlyEntryFormSchema,
  buildMonthlySalaryFields,
  resolveMonthlyEntryDefaults,
  sectionForInvalidField,
} from './monthly-entry-form.rules'
import type {
  MonthlyEntryFormOutput,
  MonthlyEntrySection,
} from './monthly-entry-form.rules'

const SAVE_FAILED_MESSAGE =
  'ჩანაწერი ვერ შეინახა. გადაამოწმეთ მონაცემები და სცადეთ ხელახლა.'

/**
 * Form state and save workflow for one employee's monthly record. `source`
 * and `current` must be the snapshot the form opened with, so a background
 * refetch cannot change the record version the save is checked against.
 */
export function useMonthlyEntryForm({
  actorId,
  month,
  userId,
  source,
  current,
  payments,
  paymentWindows,
  suggestedBaseMinor,
  canEditFirstPayment,
  onInvalidSection,
  onSaved,
  onPending,
}: {
  actorId: string
  month: string
  userId: string
  source: MonthlySource | null
  current: MonthlyDetail['current']
  payments: MonthlyDetail['payments']
  paymentWindows: MonthlyDetail['paymentWindows']
  suggestedBaseMinor: number | null
  canEditFirstPayment: boolean
  /** When the form is split into tabs, opens the tab with the first error. */
  onInvalidSection?: (section: MonthlyEntrySection) => void
  onSaved: () => void
  onPending: (value: boolean) => void
}) {
  const formRef = useRef<HTMLFormElement>(null)
  const client = useQueryClient()
  // One id per opened form makes a repeated submit of the same draft idempotent.
  const [requestId] = useState(() => crypto.randomUUID())
  const [error, setError] = useState('')
  const formSchema = buildMonthlyEntryFormSchema({
    month,
    current,
    paymentWindows,
  })

  const mutation = useMutation({
    mutationFn: (values: MonthlyEntryFormOutput) => {
      const data = buildMonthlyAdjustmentsRequest({
        values,
        month,
        userId,
        current,
        requestId,
      })
      if (!source) return setMonthlyAdjustments({ data })
      return setMonthlyEmployee({
        data: {
          ...data,
          ...buildMonthlySalaryFields({ values, source, canEditFirstPayment }),
        },
      })
    },
    retry: false,
  })

  const form = useForm({
    defaultValues: resolveMonthlyEntryDefaults({
      source,
      current,
      payments,
      suggestedBaseMinor,
    }),
    validators: { onSubmit: formSchema },
    onSubmitInvalid: ({ value }) => {
      const issue = formSchema.safeParse(value).error?.issues[0]
      if (issue && onInvalidSection) {
        onInvalidSection(sectionForInvalidField(issue.path[0]))
      }
      // Wait one frame so a newly opened tab is visible before focusing.
      requestAnimationFrame(() =>
        formRef.current
          ?.querySelector<HTMLElement>(
            onInvalidSection
              ? '[role="tabpanel"]:not([hidden]) [aria-invalid="true"]'
              : '[aria-invalid="true"]',
          )
          ?.focus(),
      )
    },
    onSubmit: async ({ value }) => {
      setError('')
      onPending(true)
      try {
        const result = await mutation.mutateAsync(formSchema.parse(value))
        if (!result.ok) {
          setError(result.message)
          toast.error(result.message)
          return
        }
        toast.success('თვის ჩანაწერი შენახულია.')
        void client.invalidateQueries({ queryKey: monthlyKey(actorId) })
        onSaved()
      } catch {
        setError(SAVE_FAILED_MESSAGE)
        toast.error(SAVE_FAILED_MESSAGE)
      } finally {
        onPending(false)
      }
    },
  })

  return { form, formRef, error, isSaving: mutation.isPending }
}

export type MonthlyEntryFormApi = ReturnType<typeof useMonthlyEntryForm>['form']
