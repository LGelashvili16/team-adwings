import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { decideAttendancePayrollItem } from '#/features/payroll/attendance-payroll.functions'
import { attendancePayrollKey } from '#/features/payroll/attendance-payroll.queries'
import type { AttendancePayrollItem } from '#/features/payroll/attendance-payroll.types'
import { monthlyKey } from '#/features/payroll/monthly.queries'
import { attendancePayrollDecisionFormSchema } from '#/features/payroll/attendance-payroll.schemas'
import { salaryToMinor } from '#/features/payroll/salary.schemas'
import { overrideSecondsFor } from '#/features/payroll/payroll-duration.rules'
import { isDecidableItemKind } from '#/features/payroll/attendance-payroll/item-kinds.rules'
import type { PayrollAttendanceDecisionAction } from '#/db/schema/payroll/payroll-attendance.schema'

/** Identifies whose month is being reviewed and which actor-scoped caches to refresh. */
export type ReviewDecisionTarget = {
  actorId: string
  month: string
  userId: string
}

export type DecisionFormValues = {
  action: PayrollAttendanceDecisionAction
  overrideAmount: string
  overrideHours: string
  note: string
  /** Converted only: the manual line's kind. */
  lineKind: 'bonus' | 'premium'
  reason: string
}

const SAVE_FAILED_MESSAGE = 'გადაწყვეტილების შენახვა ვერ მოხერხდა.'

/** Seconds the decision form starts from: what the item currently counts. */
export function decisionPrefillSeconds(item: AttendancePayrollItem) {
  return item.effectiveSeconds
}

/**
 * Saves one HR decision for an attendance payroll item. The request ID is
 * fixed for the form's lifetime so a retried submit stays idempotent, and the
 * expected version and source hash make the server reject stale decisions.
 */
export function useAttendancePayrollDecision({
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
  const client = useQueryClient()
  const [requestId] = useState(() => crypto.randomUUID())
  const [error, setError] = useState('')

  const mutation = useMutation({
    mutationFn: (values: DecisionFormValues) => {
      const itemKind = item.itemKind
      // Business trip pay is decided by editing the trip; the sheet offers no decision for it.
      if (!isDecidableItemKind(itemKind))
        return Promise.reject(new Error(SAVE_FAILED_MESSAGE))
      const isOverride = values.action === 'overridden'
      const isConversion = values.action === 'converted'
      return decideAttendancePayrollItem({
        data: {
          month: target.month,
          userId: target.userId,
          itemKey: item.itemKey,
          itemKind,
          expectedVersion: item.decision?.version ?? 0,
          sourceHash: item.sourceHash,
          action: values.action,
          overrideAmountMinor:
            (isOverride || isConversion) && values.overrideAmount
              ? salaryToMinor(values.overrideAmount)
              : null,
          overrideSeconds:
            isOverride && values.overrideHours
              ? overrideSecondsFor(
                  values.overrideHours,
                  decisionPrefillSeconds(item),
                )
              : null,
          note: values.note,
          lineKind: isConversion ? values.lineKind : undefined,
          reason: values.reason,
          requestId,
        },
      })
    },
    retry: false,
  })

  /** Accepts raw form values; parsing applies the schema's normalization (such as trimming) before sending. */
  const saveDecision = async (values: DecisionFormValues) => {
    setError('')
    onPendingChange(true)
    try {
      const parsed = attendancePayrollDecisionFormSchema.parse(values)
      const result = await mutation.mutateAsync(parsed)
      if (!result.ok) {
        setError(result.message)
        toast.error(result.message)
        return
      }
      toast.success(
        values.action === 'converted'
          ? 'თანხა დაემატა ბონუსების, პრემიებისა და ჯარიმების სიას.'
          : 'გადაწყვეტილება შენახულია.',
      )
      await Promise.all([
        client.invalidateQueries({
          queryKey: attendancePayrollKey(target.actorId),
        }),
        client.invalidateQueries({ queryKey: monthlyKey(target.actorId) }),
      ])
      onSaved()
    } catch {
      setError(SAVE_FAILED_MESSAGE)
      toast.error(SAVE_FAILED_MESSAGE)
    } finally {
      onPendingChange(false)
    }
  }

  return { saveDecision, error, isSaving: mutation.isPending }
}
