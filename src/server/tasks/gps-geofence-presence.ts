import { defineTask } from 'nitro/task'
import { processGpsGeofencePresence } from '#/features/gps/server/gps-geofence-presence.service.server'
import { processGpsOfficePresence } from '#/features/gps/server/gps-office-presence.service.server'

export default defineTask({
  async run() {
    try {
      // Job zones first: they pay crew time. The office zone only records exits and entries.
      return {
        result: await processGpsGeofencePresence(),
        office: await processGpsOfficePresence(),
      }
    } catch {
      // Nitro logs task errors; never leak database internals or employee/location data.
      throw new Error('GPS geofence presence task failed')
    }
  },
})
