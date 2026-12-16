import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import { permissionsMiddleware } from '#/lib/auth/auth.middleware'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import { enforcePolicy } from '#/lib/authorization/guards.server'
import { jobTravelDistanceSchema } from './gps-travel.schemas'
import {
  GpsTravelDistanceError,
  saveJobTravelDistance,
} from './server/gps-travel-distance.service.server'

/** Saves HR's office distance for a job, used to plan paid GPS travel. */
export const saveJobTravelDistanceFn = createServerFn({ method: 'POST' })
  .middleware([permissionsMiddleware('manage.access', 'payroll.gps.review')])
  .validator(jobTravelDistanceSchema)
  .handler(async ({ context, data }) => {
    setResponseHeader('Cache-Control', 'private, no-store')
    try {
      return {
        ok: true as const,
        value: await enforcePolicy(() =>
          saveJobTravelDistance(context.actor, data),
        ),
      }
    } catch (error) {
      if (error instanceof AuthorizationError) throw error
      return {
        ok: false as const,
        message:
          error instanceof GpsTravelDistanceError
            ? error.message
            : 'მანძილი ვერ შეინახა. სცადეთ ხელახლა.',
      }
    }
  })
