import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import { ZodError } from 'zod'
import { permissionsMiddleware } from '#/lib/auth/auth.middleware'
import { enforcePolicy } from '#/lib/authorization/guards.server'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import {
  addNonWorkingDaysSchema,
  nonWorkingDaysYearSchema,
  removeNonWorkingDaySchema,
} from './company-non-working-days.schemas'
import {
  addCompanyNonWorkingDays,
  readCompanyNonWorkingDays,
  removeCompanyNonWorkingDay,
} from './server/company-non-working-days.service.server'
import { ScheduleWorkflowError } from './server/scheduling.service.server'

async function safely<T>(action: () => Promise<T>) {
  setResponseHeader('Cache-Control', 'private, no-store')
  try {
    return { ok: true as const, value: await enforcePolicy(action) }
  } catch (error) {
    if (error instanceof AuthorizationError) throw error
    return {
      ok: false as const,
      message:
        error instanceof ScheduleWorkflowError
          ? error.message
          : error instanceof ZodError
            ? (error.issues.at(0)?.message ?? 'მონაცემები არასწორია.')
            : 'დასვენების დღეების შენახვა ან ჩატვირთვა ვერ მოხერხდა. სცადეთ ხელახლა.',
    }
  }
}

const configurator = permissionsMiddleware('attendance.configure')

export const getCompanyNonWorkingDays = createServerFn({ method: 'GET' })
  .middleware([configurator])
  .validator(nonWorkingDaysYearSchema)
  .handler(({ data, context }) =>
    safely(() => readCompanyNonWorkingDays(context.actor, data)),
  )

export const addNonWorkingDays = createServerFn({ method: 'POST' })
  .middleware([configurator])
  .validator(addNonWorkingDaysSchema)
  .handler(({ data, context }) =>
    safely(() => addCompanyNonWorkingDays(context.actor, data)),
  )

export const removeNonWorkingDay = createServerFn({ method: 'POST' })
  .middleware([configurator])
  .validator(removeNonWorkingDaySchema)
  .handler(({ data, context }) =>
    safely(() => removeCompanyNonWorkingDay(context.actor, data)),
  )
