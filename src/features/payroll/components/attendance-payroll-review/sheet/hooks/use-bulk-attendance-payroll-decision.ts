import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { decideAttendancePayrollItems } from '#/features/payroll/attendance-payroll.functions'
import { attendancePayrollKey } from '#/features/payroll/attendance-payroll.queries'
import type { AttendancePayrollItem } from '#/features/payroll/attendance-payroll.types'
import { isDecidableItemKind } from '#/features/payroll/attendance-payroll/item-kinds.rules'
import type { BulkDecisionChoice } from '#/features/payroll/attendance-payroll/decision-actions.rules'
import { monthlyKey } from '#/features/payroll/monthly.queries'
import type { ReviewDecisionTarget } from './use-attendance-payroll-decision'

const SAVE_FAILED_MESSAGE = 'გადაწყვეტილებების შენახვა ვერ მოხერხდა.'

/**
 * Saves one choice for several items. Each item gets a request ID that stays fixed while the
 * dialog is open, so a retried submit of the same batch is recognised and not saved twice; the
 * expected version and source hash make the server reject items that changed meanwhile.
 */
export function useBulkAttendancePayrollDecision({
  target,
  onSaved,
  onPendingChange,
}: {
  target: ReviewDecisionTarget
  onSaved: () => void
  onPendingChange: (pending: boolean) => void
}) {
  const client = useQueryClient()
  const [requestIds] = useState(() => new Map<string, string>())
  const [error, setError] = useState('')
  const requestIdFor = (itemKey: string) => {
    let id = requestIds.get(itemKey)
    if (!id) {
      id = crypto.randomUUID()
      requestIds.set(itemKey, id)
    }
    return id
  }

  const mutation = useMutation({
    mutationFn: ({
      choice,
      reason,
      items,
    }: {
      choice: BulkDecisionChoice
      reason: string
      items: readonly AttendancePayrollItem[]
    }) =>
      decideAttendancePayrollItems({
        data: {
          month: target.month,
          userId: target.userId,
          choice,
          reason,
          items: items.flatMap((item) =>
            // Business trip pay is never offered for a decision; the type guard narrows the kind.
            isDecidableItemKind(item.itemKind)
              ? [
                  {
                    itemKey: item.itemKey,
                    itemKind: item.itemKind,
                    expectedVersion: item.decision?.version ?? 0,
                    sourceHash: item.sourceHash,
                    requestId: requestIdFor(item.itemKey),
                  },
                ]
              : [],
          ),
        },
      }),
    retry: false,
  })

  const saveBulkDecision = async (input: {
    choice: BulkDecisionChoice
    reason: string
    items: readonly AttendancePayrollItem[]
  }) => {
    setError('')
    onPendingChange(true)
    try {
      const result = await mutation.mutateAsync(input)
      if (!result.ok) {
        setError(result.message)
        toast.error(result.message)
        return
      }
      toast.success(
        `${result.value.decided} ჩანაწერის გადაწყვეტილება შენახულია.`,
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

  return { saveBulkDecision, error, isSaving: mutation.isPending }
}
