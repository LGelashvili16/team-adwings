import { useRef, useState } from 'react'
import type { AttendancePayrollPeriod } from '#/features/payroll/attendance-payroll.types'
import type {
  LivePayrollDirectory,
  LivePayrollRow,
} from '#/features/payroll/live-payroll.types'

export type PayrollSheetSelection = {
  /** Increments per opening so the sheet remounts with fresh local filters. */
  key: number
  /** Month the sheet opened on; afterwards the sheet follows the page's `month` search param. */
  month: string
  userId: string
  employeeName: string
  initialPeriod: AttendancePayrollPeriod
  /** The actor may see manual bonuses, premiums, compensations and fines. */
  canReadPayroll: boolean
}

/**
 * Tracks which employee's sheet is open. The selection stays mounted after closing so the sheet
 * can play its exit transition, and focus returns to the button that opened it.
 */
export function usePayrollSheetSelection(
  directory: LivePayrollDirectory | null,
) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [selection, setSelection] = useState<PayrollSheetSelection | null>(null)
  const [open, setOpen] = useState(false)

  const openEmployee = (row: LivePayrollRow, trigger?: HTMLButtonElement) => {
    if (!directory) return
    triggerRef.current = trigger ?? null
    setSelection((previous) => ({
      key: (previous?.key ?? 0) + 1,
      month: directory.month,
      userId: row.userId,
      employeeName: row.employeeName,
      initialPeriod: directory.period,
      canReadPayroll: directory.canReadPayroll,
    }))
    setOpen(true)
  }

  return {
    selection,
    open,
    triggerRef,
    openEmployee,
    close: () => setOpen(false),
  }
}
