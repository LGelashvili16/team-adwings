import { defineTask } from 'nitro/task'
import { runJobDeadlineReminders } from '#/features/jobs/server/jobs.service.server'

export default defineTask({
  async run() {
    try {
      return { result: await runJobDeadlineReminders() }
    } catch {
      // Nitro logs task errors; never include database errors or job details.
      throw new Error('Job deadline reminder task failed')
    }
  },
})
