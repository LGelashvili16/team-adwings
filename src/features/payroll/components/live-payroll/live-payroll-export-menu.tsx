import { useState } from 'react'
import {
  IconChevronDown,
  IconDownload,
  IconFileTypePdf,
  IconFileTypeXls,
} from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { Spinner } from '#/components/ui/spinner'
import { formatGeorgianMonth } from '#/lib/date-format'
import { attendancePayrollPeriodSchema } from '#/features/payroll/attendance-payroll.schemas'
import { livePayrollExportPeriodLabels } from '#/features/payroll/live-payroll-export.rules'
import { useLivePayrollExport } from './hooks/use-live-payroll-export'
import type { LivePayrollExportFormat } from '#/features/payroll/live-payroll-export.rules'
import type { AttendancePayrollPeriod } from '#/features/payroll/attendance-payroll.types'

const periods: AttendancePayrollPeriod[] = ['all', 'first', 'second']

/**
 * Excel or PDF download of the shown month for the whole month or one half. The period starts
 * at the table's own and can be changed in the menu without leaving the page; search and the
 * flagged-only filter carry over, so the file lists the same people as the table.
 */
export function LivePayrollExportMenu({
  month,
  period,
  q,
  onlyFlagged,
  disabled,
}: {
  month: string
  period: AttendancePayrollPeriod
  q: string
  onlyFlagged: boolean
  disabled: boolean
}) {
  const exportPayroll = useLivePayrollExport()
  const [exportPeriod, setExportPeriod] = useState(period)
  const download = (format: LivePayrollExportFormat) =>
    exportPayroll.mutate({
      format,
      month,
      period: exportPeriod,
      q,
      onlyFlagged,
    })

  return (
    <DropdownMenu
      // Each opening starts from the period the table shows.
      onOpenChange={(open) => {
        if (open) setExportPeriod(period)
      }}
    >
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="outline"
            depth="raised"
            className="w-full md:w-auto md:shrink-0"
          />
        }
        disabled={disabled || exportPayroll.isPending}
        aria-busy={exportPayroll.isPending}
      >
        {exportPayroll.isPending ? (
          <Spinner data-icon="inline-start" aria-hidden="true" />
        ) : (
          <IconDownload data-icon="inline-start" aria-hidden="true" />
        )}
        ექსპორტი
        <IconChevronDown data-icon="inline-end" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        aria-label="ხელფასების ექსპორტი"
        className="min-w-64"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            პერიოდი: {formatGeorgianMonth(month)}
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={exportPeriod}
            onValueChange={(value) => {
              const parsed = attendancePayrollPeriodSchema.safeParse(value)
              if (parsed.success) setExportPeriod(parsed.data)
            }}
          >
            {periods.map((value) => (
              <DropdownMenuRadioItem key={value} value={value}>
                {livePayrollExportPeriodLabels[value]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={() => download('xlsx')}>
            <IconFileTypeXls aria-hidden="true" />
            Excel ჩამოტვირთვა
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => download('pdf')}>
            <IconFileTypePdf aria-hidden="true" />
            PDF ჩამოტვირთვა
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
