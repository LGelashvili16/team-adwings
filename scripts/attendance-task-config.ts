import { fileURLToPath } from 'node:url'
import type { NitroConfig } from 'nitro/types'

/** Both Nitro Vite dev and the production Node preset start this cron automatically. */
export const attendanceTaskConfig = {
  experimental: { tasks: true },
  tasks: {
    'attendance:reminders': {
      handler: fileURLToPath(
        new URL('../src/server/tasks/attendance-reminders.ts', import.meta.url),
      ),
    },
    'employees:departures': {
      handler: fileURLToPath(
        new URL('../src/server/tasks/employee-departures.ts', import.meta.url),
      ),
    },
    'gps:geofence-presence': {
      handler: fileURLToPath(
        new URL(
          '../src/server/tasks/gps-geofence-presence.ts',
          import.meta.url,
        ),
      ),
    },
    'notifications:retention': {
      handler: fileURLToPath(
        new URL(
          '../src/server/tasks/notification-retention.ts',
          import.meta.url,
        ),
      ),
    },
    'jobs:deadline-reminders': {
      handler: fileURLToPath(
        new URL(
          '../src/server/tasks/job-deadline-reminders.ts',
          import.meta.url,
        ),
      ),
    },
    'gps:retention': {
      handler: fileURLToPath(
        new URL('../src/server/tasks/gps-retention.ts', import.meta.url),
      ),
    },
  },
  scheduledTasks: {
    '* * * * *': [
      'employees:departures',
      'attendance:reminders',
      'gps:geofence-presence',
    ],
    // Daily deletion of expired data. Cron uses the process clock, which is UTC in the deployed
    // container, so this runs at 03:00 in Tbilisi (UTC+4, no daylight saving), outside working hours.
    '0 23 * * *': ['notifications:retention', 'gps:retention'],
    // Deadline reminders wait for 09:00 in Tbilisi and are single-use, so a ten-minute cadence
    // catches up after a restart without a separate schedule per timezone.
    '*/10 * * * *': ['jobs:deadline-reminders'],
  },
  modules: [
    (nitro) => {
      // The dev preset otherwise installs an unauthenticated HTTP task runner.
      nitro.options.handlers = nitro.options.handlers.filter(
        (h) => !h.route.startsWith('/_nitro/tasks'),
      )
    },
  ],
} satisfies NitroConfig
