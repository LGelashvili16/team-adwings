import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  hasEveryPermission,
  hasPermission,
} from '#/lib/authorization/permissions'
import { SalaryEditor } from '../components/salary-editor'
import { employeeSalaryQuery } from '../salary.queries'
import type { SalaryEmployee } from '../salary.types'
import type { Actor } from '#/lib/authorization/actor'

type SalaryTermsTarget = { userId: string; name: string }
type SalaryTermsDraft = {
  key: number
  employee: SalaryEmployee
  today: string
}

/**
 * Opens the salary editor from a payroll list row, so a missing salary is set without
 * leaving the list. The salary service keeps its permission checks, version guard,
 * paid-period lock and audit history; the editor refreshes the live payroll on save.
 */
export function useSalaryTermsEditor(actor: Actor) {
  const client = useQueryClient()
  const [draft, setDraft] = useState<SalaryTermsDraft | null>(null)
  const [open, setOpen] = useState(false)
  const [pendingUserId, setPendingUserId] = useState<string | null>(null)

  // Mirrors the salary service: reading the terms needs payroll access, writing needs
  // the terms grant, and an own salary needs the separate self grant.
  const canAdd = (userId: string) =>
    hasEveryPermission(actor, [
      'manage.access',
      'payroll.read.all',
      'payroll.terms.manage',
    ]) &&
    (actor.id !== userId || hasPermission(actor, 'payroll.terms.manage.self'))

  async function start(target: SalaryTermsTarget) {
    if (pendingUserId) return
    setPendingUserId(target.userId)
    try {
      // Read the current version when the form opens, so a concurrent edit is reported as a conflict.
      const result = await client.fetchQuery(
        employeeSalaryQuery(actor.id, target.userId, 1),
      )
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      setDraft({
        key: (draft?.key ?? 0) + 1,
        employee: result.value.employee,
        today: result.value.today,
      })
      setOpen(true)
    } catch {
      toast.error('ხელფასის მონაცემები ვერ ჩაიტვირთა. სცადეთ ხელახლა.')
    } finally {
      setPendingUserId(null)
    }
  }

  const editor = draft ? (
    <SalaryEditor
      // Namespaced because pages render this beside other row editors whose counters also start at 1.
      key={`salary-terms:${draft.key}`}
      actorId={actor.id}
      targets={[draft.employee]}
      today={draft.today}
      open={open}
      onClose={() => setOpen(false)}
    />
  ) : null

  return { canAdd, start, pendingUserId, editor }
}

/** What a list needs to offer the salary form on its rows. */
export type SalaryTermsAction = Pick<
  ReturnType<typeof useSalaryTermsEditor>,
  'canAdd' | 'start' | 'pendingUserId'
>
