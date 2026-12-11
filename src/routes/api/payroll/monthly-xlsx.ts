import { createFileRoute } from '@tanstack/react-router'
import { livePayrollXlsxResponse } from '#/features/payroll/server/live-payroll-export.server'

export const Route = createFileRoute('/api/payroll/monthly-xlsx')({
  server: {
    handlers: { GET: ({ request }) => livePayrollXlsxResponse(request) },
  },
})
