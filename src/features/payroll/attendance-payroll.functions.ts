import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import {
  anyPermissionMiddleware,
  authenticatedMiddleware,
  permissionsMiddleware,
} from '#/lib/auth/auth.middleware'
import { enforcePolicy } from '#/lib/authorization/guards.server'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import {
  attendancePayrollDetailSchema,
  saveAttendancePayrollBulkDecisionSchema,
  saveAttendancePayrollDecisionSchema,
} from './attendance-payroll.schemas'
import {
  livePayrollRequestSchema,
  myLivePayrollRequestSchema,
} from './live-payroll.schemas'
import {
  readLivePayroll,
  readMyLivePayroll,
} from './server/live-payroll.service.server'
import {
  AttendancePayrollError,
  readEmployeeAttendancePayrollDetail,
  saveAttendancePayrollBulkDecision,
  saveAttendancePayrollDecision,
} from './server/attendance-payroll.service.server'

async function safely<T>(action: () => Promise<T>) {
  setResponseHeader('Cache-Control', 'private, no-store')
  try {
    return { ok: true as const, value: await enforcePolicy(action) }
  } catch (error) {
    if (error instanceof AuthorizationError) throw error
    return {
      ok: false as const,
      message:
        error instanceof AttendancePayrollError
          ? error.message
          : 'ხელფასების მოთხოვნა ვერ შესრულდა. სცადეთ ხელახლა.',
    }
  }
}

const reviewReader = [
  permissionsMiddleware('manage.access'),
  anyPermissionMiddleware(
    'payroll.attendance.review',
    'payroll.gps.review',
    'payroll.read.all',
  ),
] as const

// The service checks the item: GPS items need `payroll.gps.review`, the rest attendance review.
const reviewWriter = [
  permissionsMiddleware('manage.access'),
  anyPermissionMiddleware('payroll.attendance.review', 'payroll.gps.review'),
] as const

/** Live salaries table: attendance-based pay with dated bonuses, premiums and fines. */
export const getLivePayroll = createServerFn({ method: 'GET' })
  .middleware([...reviewReader])
  .validator(livePayrollRequestSchema)
  .handler(({ context, data }) =>
    safely(() => readLivePayroll(context.actor, data)),
  )

/** The signed-in employee's own live month; every account may read only its own record. */
export const getMyLivePayroll = createServerFn({ method: 'GET' })
  .middleware([authenticatedMiddleware])
  .validator(myLivePayrollRequestSchema)
  .handler(({ context, data }) =>
    safely(() => readMyLivePayroll(context.actor, data)),
  )

export const getEmployeeAttendancePayroll = createServerFn({ method: 'GET' })
  .middleware([...reviewReader])
  .validator(attendancePayrollDetailSchema)
  .handler(({ context, data }) =>
    safely(() => readEmployeeAttendancePayrollDetail(context.actor, data)),
  )

export const decideAttendancePayrollItem = createServerFn({ method: 'POST' })
  .middleware([...reviewWriter])
  .validator(saveAttendancePayrollDecisionSchema)
  .handler(({ context, data }) =>
    safely(() => saveAttendancePayrollDecision(context.actor, data)),
  )

/** One confirm or decline choice on several waiting items of one employee's month. */
export const decideAttendancePayrollItems = createServerFn({ method: 'POST' })
  .middleware([...reviewWriter])
  .validator(saveAttendancePayrollBulkDecisionSchema)
  .handler(({ context, data }) =>
    safely(() => saveAttendancePayrollBulkDecision(context.actor, data)),
  )
