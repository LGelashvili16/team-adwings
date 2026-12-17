import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import {
  authenticatedMiddleware,
  permissionsMiddleware,
} from '#/lib/auth/auth.middleware'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import { enforcePolicy } from '#/lib/authorization/guards.server'
import {
  businessTripIdSchema,
  businessTripSearchSchema,
  cancelBusinessTripSchema,
  correctTripDriveSchema,
  recalculateBusinessTripSchema,
  saveBusinessTripSchema,
  tripCandidateSearchSchema,
  tripRoutePreviewSchema,
} from './business-trips.schemas'
import {
  BusinessTripError,
  cancelBusinessTrip,
  correctBusinessTripDrive,
  getBusinessTrip,
  getBusinessTripDefaults,
  getOwnCurrentBusinessTrip,
  listBusinessTrips,
  previewBusinessTripPay,
  previewBusinessTripRoute,
  recalculateBusinessTrip,
  saveBusinessTrip,
  searchBusinessTripCandidates,
} from './server/business-trips.service.server'

/** Runs a trip action and returns a safe Georgian result; authorization failures still throw. */
async function safely<T>(action: () => Promise<T>) {
  setResponseHeader('Cache-Control', 'private, no-store')
  try {
    return { ok: true as const, value: await enforcePolicy(action) }
  } catch (error) {
    if (error instanceof AuthorizationError) throw error
    return {
      ok: false as const,
      message:
        error instanceof BusinessTripError
          ? error.message
          : 'მოთხოვნა ვერ შესრულდა. სცადეთ ხელახლა.',
    }
  }
}

// The middleware is the first gate; every service rechecks the stored account inside its transaction.
const manager = permissionsMiddleware('manage.access', 'business_trips.manage')

export const getBusinessTripsFn = createServerFn({ method: 'GET' })
  .middleware([manager])
  .validator(businessTripSearchSchema)
  .handler(({ context, data }) =>
    safely(() => listBusinessTrips(context.actor, data)),
  )

export const getBusinessTripFn = createServerFn({ method: 'GET' })
  .middleware([manager])
  .validator(businessTripIdSchema)
  .handler(({ context, data }) =>
    safely(() => getBusinessTrip(context.actor, data)),
  )

export const getBusinessTripDefaultsFn = createServerFn({ method: 'GET' })
  .middleware([manager])
  .handler(({ context }) =>
    safely(() => getBusinessTripDefaults(context.actor)),
  )

export const searchBusinessTripCandidatesFn = createServerFn({ method: 'GET' })
  .middleware([manager])
  .validator(tripCandidateSearchSchema)
  .handler(({ context, data }) =>
    safely(() => searchBusinessTripCandidates(context.actor, data)),
  )

export const saveBusinessTripFn = createServerFn({ method: 'POST' })
  .middleware([manager])
  .validator(saveBusinessTripSchema)
  .handler(({ context, data }) =>
    safely(() => saveBusinessTrip(context.actor, data)),
  )

// A read of unsaved form data that may call a routing provider, so it is an explicit POST.
export const previewBusinessTripPayFn = createServerFn({ method: 'POST' })
  .middleware([manager])
  .validator(saveBusinessTripSchema)
  .handler(({ context, data }) =>
    safely(() => previewBusinessTripPay(context.actor, data)),
  )

export const cancelBusinessTripFn = createServerFn({ method: 'POST' })
  .middleware([manager])
  .validator(cancelBusinessTripSchema)
  .handler(({ context, data }) =>
    safely(() => cancelBusinessTrip(context.actor, data)),
  )

export const recalculateBusinessTripFn = createServerFn({ method: 'POST' })
  .middleware([manager])
  .validator(recalculateBusinessTripSchema)
  .handler(({ context, data }) =>
    safely(() => recalculateBusinessTrip(context.actor, data)),
  )

export const correctBusinessTripDriveFn = createServerFn({ method: 'POST' })
  .middleware([manager])
  .validator(correctTripDriveSchema)
  .handler(({ context, data }) =>
    safely(() => correctBusinessTripDrive(context.actor, data)),
  )

// A read, but it may call a routing provider, so like the address search it is an explicit POST.
export const previewBusinessTripRouteFn = createServerFn({ method: 'POST' })
  .middleware([manager])
  .validator(tripRoutePreviewSchema)
  .handler(({ context, data }) =>
    safely(() => previewBusinessTripRoute(context.actor, data)),
  )

/** The signed-in person's own trip today, for the clock card banner (decision 18). */
export const getOwnCurrentBusinessTripFn = createServerFn({ method: 'GET' })
  .middleware([authenticatedMiddleware])
  .handler(({ context }) =>
    safely(() => getOwnCurrentBusinessTrip(context.actor)),
  )
