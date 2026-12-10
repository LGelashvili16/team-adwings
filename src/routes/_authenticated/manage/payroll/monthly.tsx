import { createFileRoute, redirect } from '@tanstack/react-router'
import { pageHead } from '#/lib/page-head'
import {
  hasAnyPermission,
  hasPermission,
} from '#/lib/authorization/permissions'
import { livePayrollSearchSchema } from '#/features/payroll/live-payroll.schemas'
import { LivePayrollPage } from '#/features/payroll/pages/live-payroll-page'

export const Route = createFileRoute('/_authenticated/manage/payroll/monthly')({
  validateSearch: livePayrollSearchSchema,
  beforeLoad: ({ context, search }) => {
    if (
      !hasPermission(context.actor, 'manage.access') ||
      !hasAnyPermission(context.actor, [
        'payroll.read.all',
        'payroll.attendance.review',
        'payroll.gps.review',
      ])
    ) {
      throw { status: 403, code: 'FORBIDDEN' }
    }
    // Adjustments used to live on this route as `?view=bonuses`; keep old links working.
    if (search.view === 'bonuses')
      throw redirect({
        to: '/manage/payroll/adjustments',
        search: { month: search.month, q: search.q, page: 1 },
        replace: true,
      })
  },
  head: () =>
    pageHead(
      'თვის ხელფასები',
      'თანამშრომლების მიმდინარე ხელფასები, ბონუსები, პრემიები და ჯარიმები.',
    ),
  component: LivePayrollPage,
})
