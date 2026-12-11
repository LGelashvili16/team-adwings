import { createFileRoute } from '@tanstack/react-router'
import { livePayrollPdfResponse } from '#/features/payroll/server/live-payroll-export.server'

export const Route = createFileRoute('/api/payroll/monthly-pdf')({
  server: {
    handlers: { GET: ({ request }) => livePayrollPdfResponse(request) },
  },
})
