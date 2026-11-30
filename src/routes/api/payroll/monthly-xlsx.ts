import { createFileRoute } from '@tanstack/react-router'
import { monthlyPayrollXlsxResponse } from '#/features/payroll/server/monthly-export.server'

export const Route = createFileRoute('/api/payroll/monthly-xlsx')({
  server: {
    handlers: { GET: ({ request }) => monthlyPayrollXlsxResponse(request) },
  },
})
