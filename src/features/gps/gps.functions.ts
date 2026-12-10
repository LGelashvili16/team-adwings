import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import {
  authenticatedMiddleware,
  permissionsMiddleware,
} from '#/lib/auth/auth.middleware'
import { enforcePolicy } from '#/lib/authorization/guards.server'
import {
  gpsDeviceParams,
  gpsHistoryInput,
  gpsMapSchema,
  gpsSaveSchema,
} from './gps.schemas'
import {
  readGpsDiagnostics,
  readGpsHistory,
  readGpsLowBatteryDevices,
  readGpsMapDevices,
  readOwnJobGpsLowBatteryDevices,
  saveGpsDevice,
} from './server/gps-management.service.server'

export const getGpsDiagnostics = createServerFn({ method: 'GET' })
  .middleware([permissionsMiddleware('manage.access', 'gps.read')])
  .validator(gpsDeviceParams)
  .handler(({ context, data }) => {
    setResponseHeader('Cache-Control', 'private, no-store')
    return enforcePolicy(() => readGpsDiagnostics(context.actor, data.deviceId))
  })

export const getGpsHistory = createServerFn({ method: 'GET' })
  .middleware([permissionsMiddleware('manage.access', 'gps.read')])
  .validator(gpsHistoryInput)
  .handler(({ context, data }) => {
    setResponseHeader('Cache-Control', 'private, no-store')
    return enforcePolicy(() => readGpsHistory(context.actor, data))
  })

export const getGpsMapDevices = createServerFn({ method: 'GET' })
  .middleware([permissionsMiddleware('manage.access', 'gps.read')])
  .validator(gpsMapSchema)
  .handler(({ context, data }) => {
    setResponseHeader('Cache-Control', 'private, no-store')
    return enforcePolicy(() => readGpsMapDevices(context.actor, data))
  })

/** Takes no input; scope is the caller's GPS read grant, re-checked in the service. */
export const getGpsLowBatteryDevices = createServerFn({ method: 'GET' })
  .middleware([permissionsMiddleware('manage.access', 'gps.read')])
  .handler(({ context }) => {
    setResponseHeader('Cache-Control', 'private, no-store')
    return enforcePolicy(() => readGpsLowBatteryDevices(context.actor))
  })

/** Takes no input; scope is derived from the session actor's own open jobs, never from the client. */
export const getOwnJobGpsLowBatteryDevices = createServerFn({ method: 'GET' })
  .middleware([authenticatedMiddleware])
  .handler(({ context }) => {
    setResponseHeader('Cache-Control', 'private, no-store')
    return readOwnJobGpsLowBatteryDevices(context.actor)
  })

export const updateGpsDevice = createServerFn({ method: 'POST' })
  .middleware([
    permissionsMiddleware('manage.access', 'gps.read', 'gps.manage'),
  ])
  .validator(gpsSaveSchema)
  .handler(({ context, data }) => {
    setResponseHeader('Cache-Control', 'private, no-store')
    return enforcePolicy(() => saveGpsDevice(context.actor, data))
  })
