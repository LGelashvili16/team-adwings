import { defineTask } from 'nitro/task'
import { purgeExpiredGpsPositions } from '#/features/gps/server/gps-retention.service.server'

export default defineTask({
  async run() {
    try {
      return { result: await purgeExpiredGpsPositions() }
    } catch {
      // Nitro logs task errors; never leak database internals or location data.
      throw new Error('GPS retention task failed')
    }
  },
})
