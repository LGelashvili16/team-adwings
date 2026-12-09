import { createColumnHelper, tableFeatures } from '@tanstack/react-table'
import type { LivePayrollRow } from '#/features/payroll/live-payroll.types'

/** The table uses no client-side table features: filtering and paging happen on the server. */
export const livePayrollTableFeatures = tableFeatures({})

export const livePayrollColumnHelper = createColumnHelper<
  typeof livePayrollTableFeatures,
  LivePayrollRow
>()

/** Opens an employee's attendance and pay sheet, returning focus to the trigger on close. */
export type OpenEmployeeSheet = (
  row: LivePayrollRow,
  trigger?: HTMLButtonElement,
) => void
