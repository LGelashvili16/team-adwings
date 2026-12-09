import { createFileRoute } from '@tanstack/react-router'
import { pageHead } from '#/lib/page-head'
import { mySalaryPageSearchSchema } from '#/features/payroll/live-payroll.schemas'
import { MySalaryPage } from '#/features/payroll/pages/my-salary-page'

export const Route = createFileRoute('/_authenticated/payroll')({
  validateSearch: mySalaryPageSearchSchema,
  head: () =>
    pageHead(
      'ხელფასი',
      'თქვენი გამომუშავებული ხელფასი, უწყისები და ხელფასის ისტორია.',
    ),
  component: MySalaryPage,
})
