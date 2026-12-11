import { keepPreviousData, queryOptions } from '@tanstack/react-query'
import {
  getEmployeeAttendancePayroll,
  getLivePayroll,
  getMyLivePayroll,
} from './attendance-payroll.functions'
import type {
  LivePayrollRequest,
  MyLivePayrollRequest,
} from './live-payroll.schemas'

export const attendancePayrollKey = (actorId: string) =>
  ['payroll-attendance-review', actorId] as const

/**
 * Live salaries. It shares the attendance key prefix so an approved or adjusted proposal in the
 * employee sheet refreshes the table immediately.
 */
export const livePayrollQuery = (
  actorId: string,
  request: LivePayrollRequest,
) =>
  queryOptions({
    queryKey: [...attendancePayrollKey(actorId), 'live', request] as const,
    queryFn: () => getLivePayroll({ data: request }),
    placeholderData: keepPreviousData,
    staleTime: 0,
    retry: false,
  })

export const employeeAttendancePayrollQuery = (
  actorId: string,
  month: string,
  userId: string,
) =>
  queryOptions({
    queryKey: [
      ...attendancePayrollKey(actorId),
      'employee',
      month,
      userId,
    ] as const,
    queryFn: () => getEmployeeAttendancePayroll({ data: { month, userId } }),
    staleTime: 0,
    retry: false,
  })

export const myLivePayrollKey = (actorId: string) =>
  ['my-live-payroll', actorId] as const

/**
 * The employee's own live month on /payroll and the dashboard salary widget. Refreshes with the
 * window so new work shows up.
 */
export const myLivePayrollQuery = (
  actorId: string,
  request: MyLivePayrollRequest,
) =>
  queryOptions({
    queryKey: [...myLivePayrollKey(actorId), request] as const,
    queryFn: () => getMyLivePayroll({ data: request }),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    retry: false,
  })
