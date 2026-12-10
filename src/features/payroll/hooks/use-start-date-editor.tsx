import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { EmploymentEditor } from '#/features/employees/components/employment-editor'
import {
  employmentKey,
  employmentQuery,
} from '#/features/employees/employment.queries'
import { hasPermission } from '#/lib/authorization/permissions'
import { attendancePayrollKey } from '../attendance-payroll.queries'
import { monthlyKey } from '../monthly.queries'
import { salaryKey } from '../salary.queries'
import type { Actor } from '#/lib/authorization/actor'

type StartDateTarget = { userId: string; name: string }
type StartDateDraft = StartDateTarget & {
  key: number
  revision: number
  today: string
}

/**
 * Opens the employees feature's own employment form from payroll screens, so a
 * missing employment start date is added without leaving payroll. The employees
 * service keeps its permission checks, revision guard and audit history.
 */
export function useStartDateEditor(actor: Actor) {
  const client = useQueryClient()
  const [draft, setDraft] = useState<StartDateDraft | null>(null)
  const [open, setOpen] = useState(false)
  const [pendingUserId, setPendingUserId] = useState<string | null>(null)

  // The employees service refuses self-edits, so the action follows the same rule.
  const canAdd = (userId: string) =>
    actor.id !== userId && hasPermission(actor, 'employees.employment.manage')

  const refreshPayroll = (userId: string) => {
    void client.invalidateQueries({ queryKey: salaryKey(actor.id) })
    void client.invalidateQueries({ queryKey: attendancePayrollKey(actor.id) })
    void client.invalidateQueries({ queryKey: monthlyKey(actor.id) })
    void client.invalidateQueries({ queryKey: employmentKey(actor.id, userId) })
  }

  async function start(target: StartDateTarget) {
    if (pendingUserId) return
    setPendingUserId(target.userId)
    try {
      // Read the current revision when the form opens, so a concurrent edit is reported as a conflict.
      const result = await client.fetchQuery(
        employmentQuery(actor.id, target.userId, 1, 1),
      )
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      if (result.value.confirmed) {
        toast.info('დასაქმების თარიღი უკვე დამატებულია.')
        refreshPayroll(target.userId)
        return
      }
      setDraft({
        ...target,
        key: (draft?.key ?? 0) + 1,
        revision: result.value.revision,
        today: result.value.today,
      })
      setOpen(true)
    } catch {
      toast.error('დასაქმების მონაცემები ვერ ჩაიტვირთა. სცადეთ ხელახლა.')
    } finally {
      setPendingUserId(null)
    }
  }

  const editor = draft ? (
    <EmploymentEditor
      // Namespaced because pages render this beside other row editors whose counters also start at 1.
      key={`start-date:${draft.key}`}
      open={open}
      draft={{
        key: draft.key,
        revision: draft.revision,
        mode: 'create',
        period: null,
      }}
      userId={draft.userId}
      name={draft.name}
      today={draft.today}
      onClose={() => setOpen(false)}
      onSaved={() => refreshPayroll(draft.userId)}
    />
  ) : null

  return { canAdd, start, pendingUserId, editor }
}

/** What a list needs to offer the start date form on its rows. */
export type StartDateAction = Pick<
  ReturnType<typeof useStartDateEditor>,
  'canAdd' | 'start' | 'pendingUserId'
>
