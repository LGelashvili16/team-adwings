import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import {
  authenticatedMiddleware,
  permissionsMiddleware,
} from '#/lib/auth/auth.middleware'
import { enforcePolicy } from '#/lib/authorization/guards.server'
import { gpsFleetBatteryPermissions } from './gps.rules'
import {
  gpsDeviceParams,
  gpsHistoryInput,
  gpsMapSchema,
  gpsRemoveSchema,
  gpsSaveSchema,
} from './gps.schemas'
import {
  readGpsDiagnostics,
  readGpsHistory,
  readGpsBatteryLevels,
  readGpsMapDevices,
  readOwnJobGpsBatteryLevels,
  removeGpsDevice,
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
export const getGpsBatteryLevels = createServerFn({ method: 'GET' })
  .middleware([permissionsMiddleware(...gpsFleetBatteryPermissions)])
  .handler(({ context }) => {
    setResponseHeader('Cache-Control', 'private, no-store')
    return enforcePolicy(() => readGpsBatteryLevels(context.actor))
  })

/** Takes no input; scope is derived from the session actor's own open jobs, never from the client. */
export const getOwnJobGpsBatteryLevels = createServerFn({ method: 'GET' })
  .middleware([authenticatedMiddleware])
  .handler(({ context }) => {
    setResponseHeader('Cache-Control', 'private, no-store')
    return readOwnJobGpsBatteryLevels(context.actor)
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

export const deleteGpsDevice = createServerFn({ method: 'POST' })
  .middleware([
    permissionsMiddleware('manage.access', 'gps.read', 'gps.manage'),
  ])
  .validator(gpsRemoveSchema)
  .handler(({ context, data }) => {
    setResponseHeader('Cache-Control', 'private, no-store')
    return enforcePolicy(() => removeGpsDevice(context.actor, data))
  })
