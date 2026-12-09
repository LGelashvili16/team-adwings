import { createFileRoute, redirect } from '@tanstack/react-router'
import { z } from 'zod'
import { attendancePayrollPeriodSchema } from '#/features/payroll/attendance-payroll.schemas'
import { payrollMonthSchema } from '#/features/payroll/salary.schemas'

/** Attendance calculations merged into the live salaries table; old links keep their month and half. */
export const Route = createFileRoute('/_authenticated/manage/payroll/review')({
  validateSearch: z.object({
    month: payrollMonthSchema.optional().catch(undefined),
    period: attendancePayrollPeriodSchema.optional().catch(undefined),
  }),
  beforeLoad: ({ search }) => {
    throw redirect({
      to: '/manage/payroll/monthly',
      search: { month: search.month, period: search.period, details: true },
      replace: true,
    })
  },
})
