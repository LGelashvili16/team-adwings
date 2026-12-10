import { useRef, useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { setMonthlyAdjustments } from '#/features/payroll/monthly.functions'
import { monthlyKey } from '#/features/payroll/monthly.queries'
import { attendancePayrollKey } from '#/features/payroll/attendance-payroll.queries'
import type { MonthlyDetail } from '#/features/payroll/monthly.types'
import {
  buildAdjustmentsFormSchema,
  buildAdjustmentsRequest,
  requiresAdjustmentLine,
  resolveAdjustmentsDefaults,
} from './adjustments-form.rules'
import type { AdjustmentsFormOutput } from './adjustments-form.rules'

const SAVE_FAILED_MESSAGE =
  'ჩანაწერი ვერ შეინახა. გადაამოწმეთ მონაცემები და სცადეთ ხელახლა.'

/**
 * Form state and save workflow for one employee's monthly adjustments. `current` must be the
 * snapshot the form opened with, so a background refetch cannot change the version the save
 * is checked against.
 */
export function useAdjustmentsForm({
  actorId,
  month,
  userId,
  current,
  onSaved,
  onPending,
}: {
  actorId: string
  month: string
  userId: string
  current: MonthlyDetail['current']
  onSaved: () => void
  onPending: (value: boolean) => void
}) {
  const formRef = useRef<HTMLFormElement>(null)
  const client = useQueryClient()
  // One id per opened form makes a repeated submit of the same draft idempotent.
  const [requestId] = useState(() => crypto.randomUUID())
  const [error, setError] = useState('')
  const formSchema = buildAdjustmentsFormSchema(
    month,
    requiresAdjustmentLine(current),
  )

  const mutation = useMutation({
    mutationFn: (values: AdjustmentsFormOutput) =>
      setMonthlyAdjustments({
        data: buildAdjustmentsRequest({
          values,
          month,
          userId,
          current,
          requestId,
        }),
      }),
    retry: false,
  })

  const form = useForm({
    defaultValues: resolveAdjustmentsDefaults({ current }),
    validators: { onSubmit: formSchema },
    onSubmitInvalid: () => {
      // Wait one frame so error states are rendered before focusing the first invalid field.
      requestAnimationFrame(() =>
        formRef.current
          ?.querySelector<HTMLElement>('[aria-invalid="true"]')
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
        toast.success('ჩანაწერები შენახულია.')
        // Lines feed both the adjustments tab and the live salaries table.
        void client.invalidateQueries({ queryKey: monthlyKey(actorId) })
        void client.invalidateQueries({
          queryKey: attendancePayrollKey(actorId),
        })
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

export type AdjustmentsFormApi = ReturnType<typeof useAdjustmentsForm>['form']
