import '@tanstack/react-start/server-only'
import { readActorFromHeaders } from '#/lib/auth/session.server'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import { livePayrollExportSchema } from '../live-payroll.schemas'
import { livePayrollExportFilename } from '../live-payroll-export.rules'
import { AttendancePayrollError } from './attendance-payroll.service.server'
import { readLivePayrollExport } from './live-payroll.service.server'
import type { LivePayrollExportFormat } from '../live-payroll-export.rules'
import type { LivePayrollExport } from './live-payroll.service.server'

/** Salary files are personal data: never cached by the browser or a shared proxy. */
const privateHeaders = { 'Cache-Control': 'private, no-store' }

export const livePayrollExportContentTypes: Record<
  LivePayrollExportFormat,
  string
> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
}

/**
 * GET download of the salaries table. HTTP routes are not covered by server-function middleware,
 * so this reads the session itself, validates the query with Zod and lets the service check the
 * stored permissions. Errors are short Georgian plain text for the page's toast.
 */
async function exportLivePayroll(
  request: Request,
  format: LivePayrollExportFormat,
  body: (report: LivePayrollExport) => Promise<BodyInit>,
) {
  const fail = (message: string, status: number) =>
    new Response(message, {
      status,
      headers: {
        ...privateHeaders,
        'Content-Type': 'text/plain; charset=utf-8',
      },
    })

  try {
    const actor = await readActorFromHeaders(request.headers, true)
    if (!actor) return fail('გთხოვთ, გაიაროთ ავტორიზაცია.', 401)
    const input = livePayrollExportSchema.safeParse(
      Object.fromEntries(new URL(request.url).searchParams),
    )
    if (!input.success) return fail(input.error.issues[0].message, 400)

    const report = await readLivePayrollExport(actor, input.data)
    const filename = livePayrollExportFilename(
      report.month,
      report.period,
      format,
    )
    return new Response(await body(report), {
      headers: {
        ...privateHeaders,
        'Content-Type': livePayrollExportContentTypes[format],
        'Content-Disposition': `attachment; filename="${filename}"`,
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    if (error instanceof AuthorizationError)
      return fail('ხელფასების ექსპორტის უფლება არ გაქვთ.', 403)
    if (error instanceof AttendancePayrollError) return fail(error.message, 422)
    return fail('ხელფასების ექსპორტი ვერ შესრულდა. სცადეთ ხელახლა.', 500)
  }
}

export function livePayrollXlsxResponse(request: Request) {
  return exportLivePayroll(request, 'xlsx', async (report) => {
    const { buildLivePayrollXlsx } = await import('./live-payroll-xlsx.server')
    return new Uint8Array(buildLivePayrollXlsx(report))
  })
}

export function livePayrollPdfResponse(request: Request) {
  return exportLivePayroll(request, 'pdf', async (report) => {
    const { streamLivePayrollPdf } = await import('./live-payroll-pdf.server')
    return streamLivePayrollPdf(report)
  })
}
