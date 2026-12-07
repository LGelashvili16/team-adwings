import { createFileRoute } from '@tanstack/react-router'
import { requirePageAnyPermission } from '#/lib/auth/auth.functions'
import { pageHead } from '#/lib/page-head'
import { PayrollRatesPage } from '#/features/payroll/rates/pages/payroll-rates-page'
import { payrollRatesSearchSchema } from '#/features/payroll/rates/payroll-rates.schemas'

export const Route = createFileRoute('/_authenticated/manage/payroll/rates')({
  validateSearch: payrollRatesSearchSchema,
  // manage.access is inherited from the management layout; the server rechecks every grant.
  beforeLoad: () =>
    requirePageAnyPermission({
      data: { permissions: ['payroll.read.all', 'payroll.configure'] },
    }),
  head: () =>
    pageHead(
      'ანაზღაურების წესები',
      'საათობრივი დიაპაზონები, დანამატები და მათი მოქმედების თვეები.',
    ),
  component: PayrollRatesPage,
})
