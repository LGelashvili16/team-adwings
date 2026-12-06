import { useRef, useState } from 'react'
import type {
  AttendancePayrollPeriod,
  AttendancePayrollReviewDirectory,
  AttendancePayrollReviewRow,
} from '#/features/payroll/attendance-payroll.types'

export type ReviewSheetSelection = {
  /** Increments per opening so the sheet remounts with fresh local filters. */
  key: number
  month: string
  userId: string
  employeeName: string
  initialPeriod: AttendancePayrollPeriod
  initialWeek?: number
  initialDate?: string
}

/**
 * Tracks which employee's review sheet is open. The selection stays mounted
 * after closing so the sheet can play its exit transition, and focus returns
 * to the button that opened it.
 */
export function useReviewSheetSelection(
  directory: AttendancePayrollReviewDirectory | null,
  searchWeek: number | undefined,
) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [selection, setSelection] = useState<ReviewSheetSelection | null>(null)
  const [open, setOpen] = useState(false)

  const openEmployee = (
    row: AttendancePayrollReviewRow,
    trigger?: HTMLButtonElement,
    initialDate?: string,
  ) => {
    if (!directory) return
    triggerRef.current = trigger ?? null
    setSelection((previous) => ({
      key: (previous?.key ?? 0) + 1,
      month: directory.month,
      userId: row.userId,
      employeeName: row.employeeName,
      initialPeriod: directory.period,
      initialWeek: directory.week ?? searchWeek,
      initialDate,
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
