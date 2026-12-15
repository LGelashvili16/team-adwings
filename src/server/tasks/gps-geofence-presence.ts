import { defineTask } from 'nitro/task'
import { processGpsJobDepartures } from '#/features/attendance/server/attendance-gps-departure.service.server'
import { processGpsGeofencePresence } from '#/features/gps/server/gps-geofence-presence.service.server'
import { processGpsOfficePresence } from '#/features/gps/server/gps-office-presence.service.server'

export default defineTask({
  async run() {
    try {
      // Job zones first: they pay crew time. The office zone then records exits and entries, and
      // the departures step reads both to end crew members' after-hours sessions.
      return {
        result: await processGpsGeofencePresence(),
        office: await processGpsOfficePresence(),
        departures: await processGpsJobDepartures(),
      }
    } catch {
      // Nitro logs task errors; never leak database internals or employee/location data.
      throw new Error('GPS geofence presence task failed')
    }
  },
})
