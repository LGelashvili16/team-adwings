import { createFileRoute, redirect } from '@tanstack/react-router'

/** Payout schedules were retired with payout recording; the remaining pay rules live on the rates tab. */
export const Route = createFileRoute('/_authenticated/manage/payroll/settings')(
  {
    beforeLoad: () => {
      throw redirect({ to: '/manage/payroll/rates', replace: true })
    },
  },
)
