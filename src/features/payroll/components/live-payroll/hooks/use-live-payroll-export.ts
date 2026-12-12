import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { livePayrollExportFilename } from '#/features/payroll/live-payroll-export.rules'
import type { LivePayrollExportFormat } from '#/features/payroll/live-payroll-export.rules'
import type { AttendancePayrollPeriod } from '#/features/payroll/attendance-payroll.types'

const endpoints: Record<LivePayrollExportFormat, string> = {
  xlsx: '/api/payroll/monthly-xlsx',
  pdf: '/api/payroll/monthly-pdf',
}

const contentTypes: Record<LivePayrollExportFormat, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
}

const fallbackError = 'ხელფასების ექსპორტი ვერ შესრულდა. სცადეთ ხელახლა.'

export type LivePayrollExportInput = {
  format: LivePayrollExportFormat
  month: string
  period: AttendancePayrollPeriod
  q: string
  onlyFlagged: boolean
}

/** Server messages are short Georgian plain text; anything else falls back to the generic one. */
async function readError(response: Response) {
  const type = response.headers.get('Content-Type') ?? ''
  if (!type.startsWith('text/plain')) return fallbackError
  const message = (await response.text()).trim()
  return message && message.length <= 200 ? message : fallbackError
}

/**
 * Downloads the salaries table as Excel or PDF through the export routes, then saves the file
 * from a temporary object URL. One toast reports the outcome of each download.
 */
export function useLivePayrollExport() {
  return useMutation({
    mutationFn: async (input: LivePayrollExportInput) => {
      const params = new URLSearchParams({
        month: input.month,
        period: input.period,
        q: input.q,
        onlyFlagged: String(input.onlyFlagged),
      })
      const response = await fetch(`${endpoints[input.format]}?${params}`)
      if (!response.ok) throw new Error(await readError(response))
      if (response.headers.get('Content-Type') !== contentTypes[input.format])
        throw new Error(fallbackError)
      return {
        filename: livePayrollExportFilename(
          input.month,
          input.period,
          input.format,
        ),
        file: await response.blob(),
      }
    },
    onSuccess: ({ filename, file }) => {
      const url = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      // The click starts the download synchronously; release the blob once it has begun.
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast.success(`${filename} ჩამოიტვირთა.`)
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : fallbackError),
  })
}
