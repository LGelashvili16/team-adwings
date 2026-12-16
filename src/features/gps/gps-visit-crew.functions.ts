import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import { permissionsMiddleware } from '#/lib/auth/auth.middleware'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import { enforcePolicy } from '#/lib/authorization/guards.server'
import {
  gpsVisitCrewCorrectionSchema,
  gpsVisitCrewReadSchema,
} from './gps-visit-crew.schemas'
import {
  GpsCrewError,
  correctGpsVisitCrew,
  readGpsVisitCrew,
} from './server/gps-visit-crew.service.server'

async function safely<T>(action: () => Promise<T>) {
  setResponseHeader('Cache-Control', 'private, no-store')
  try {
    return { ok: true as const, value: await enforcePolicy(action) }
  } catch (error) {
    if (error instanceof AuthorizationError) throw error
    return {
      ok: false as const,
      message:
        error instanceof GpsCrewError
          ? error.message
          : 'შემსრულებლების მოთხოვნა ვერ შესრულდა. სცადეთ ხელახლა.',
    }
  }
}

const gpsReviewer = [
  permissionsMiddleware('manage.access', 'payroll.gps.review'),
] as const

export const getGpsVisitCrew = createServerFn({ method: 'GET' })
  .middleware(gpsReviewer)
  .validator(gpsVisitCrewReadSchema)
  .handler(({ context, data }) =>
    safely(() => readGpsVisitCrew(context.actor, data)),
  )

export const saveGpsVisitCrewCorrection = createServerFn({ method: 'POST' })
  .middleware(gpsReviewer)
  .validator(gpsVisitCrewCorrectionSchema)
  .handler(({ context, data }) =>
    safely(() => correctGpsVisitCrew(context.actor, data)),
  )
