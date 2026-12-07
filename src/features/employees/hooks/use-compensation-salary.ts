import { useQuery } from '@tanstack/react-query'
import { employeeSalaryQuery } from '#/features/payroll/salary.queries'
import type { CompensationSalary } from '../components/end-employment-compensation'

/**
 * Salary agreement in effect on the last working day, used only to preview the
 * one- and two-month compensation amounts. The server prices them again from
 * its own records, so this read never decides the paid amount.
 */
export function useCompensationSalary({
  actorId,
  userId,
  endDate,
  enabled,
}: {
  actorId: string
  userId: string
  endDate: string
  enabled: boolean
}): CompensationSalary {
  const query = useQuery({
    ...employeeSalaryQuery(actorId, userId, 1),
    enabled,
  })
  if (query.isPending) return { status: 'loading' }
  if (!query.data?.ok) return { status: 'ready', term: null }
  const { current, next } = query.data.value.employee
  const term = next && endDate && next.effectiveFrom <= endDate ? next : current
  return { status: 'ready', term }
}
