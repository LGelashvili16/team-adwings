import { createFileRoute } from '@tanstack/react-router'
import { pageHead } from '#/lib/page-head'
import { requireSalaryWorkspace } from '#/features/payroll/salary.access'
import { adjustmentsSearchSchema } from '#/features/payroll/monthly.schemas'
import { PayrollAdjustmentsPage } from '#/features/payroll/pages/payroll-adjustments-page'

export const Route = createFileRoute(
  '/_authenticated/manage/payroll/adjustments',
)({
  validateSearch: adjustmentsSearchSchema,
  beforeLoad: ({ context }) => requireSalaryWorkspace(context.actor),
  head: () =>
    pageHead(
      'ბონუსები, პრემიები და ჯარიმები',
      'თანამშრომლების თარიღიანი ბონუსები, პრემიები და ჯარიმები თვის მიხედვით.',
    ),
  component: PayrollAdjustmentsPage,
})
