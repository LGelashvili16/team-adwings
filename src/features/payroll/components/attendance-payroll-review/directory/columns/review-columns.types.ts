import { createColumnHelper, tableFeatures } from '@tanstack/react-table'
import type { AttendancePayrollReviewRow } from '#/features/payroll/attendance-payroll.types'

/** The directory uses no client-side table features: filtering, sorting and paging happen on the server. */
export const reviewTableFeatures = tableFeatures({})

export const reviewColumnHelper = createColumnHelper<
  typeof reviewTableFeatures,
  AttendancePayrollReviewRow
>()

/** Opens an employee's review sheet, optionally focused on one day of the selected week. */
export type OpenEmployeeSheet = (
  row: AttendancePayrollReviewRow,
  trigger?: HTMLButtonElement,
  initialDate?: string,
) => void
