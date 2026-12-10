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
  /** Day the sheet starts filtered to, when a link asked for one. */
  initialDate?: string
  /** The actor may see manual bonuses, premiums, compensations and fines. */
  canReadPayroll: boolean
}

/** A sheet requested by the page URL, such as a link from an attendance GPS chip. */
export type LinkedPayrollSheet = {
  month: string
  userId: string
  date?: string
  canReadPayroll: boolean
}

/**
 * Tracks which employee's sheet is open. The selection stays mounted after closing so the sheet
 * can play its exit transition, and focus returns to the button that opened it. A linked sheet
 * only seeds the first render: the page arrives with it open, then rows take over.
 */
export function usePayrollSheetSelection(
  directory: LivePayrollDirectory | null,
  linked: LinkedPayrollSheet | null = null,
) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [selection, setSelection] = useState<PayrollSheetSelection | null>(
    () =>
      linked
        ? {
            key: 1,
            month: linked.month,
            userId: linked.userId,
            // The sheet shows the name from its own data until a row supplies one.
            employeeName: '',
            initialPeriod: 'all',
            initialDate: linked.date,
            canReadPayroll: linked.canReadPayroll,
          }
        : null,
  )
  const [open, setOpen] = useState(linked !== null)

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
