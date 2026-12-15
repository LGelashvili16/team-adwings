import { haversineMeters } from './gps-geofence.rules'
import type {
  FixObservation,
  GeofenceZone,
  PresenceSnapshot,
  PresenceTransitionAction,
} from './gps-geofence.rules'
import type { GpsOfficeCrossingKind } from '#/db/schema/gps/gps-office-presence.schema'

/**
 * Settled office state from a tracker's first evaluated fix, used when the tracker has no office
 * state yet or the office was moved. It is a starting point, not a crossing: a vehicle already
 * parked at the office when the office is first set must not record an entry, and one already on
 * the road must not record an exit.
 */
export function initialOfficePresence(
  fix: FixObservation,
  zone: GeofenceZone,
): PresenceSnapshot {
  const inside =
    haversineMeters(
      fix.latitude,
      fix.longitude,
      zone.latitude,
      zone.longitude,
    ) <=
    zone.diameterMeters / 2
  return {
    state: inside ? 'inside' : 'outside',
    candidateSince: null,
    candidateFixId: null,
    lastFixAt: fix.fixAt,
    lastInsideFixAt: inside ? fix.fixAt : null,
  }
}

/**
 * Confirmed office crossings of one state machine step, with the same dwell rules as a job zone:
 * an exit after 5 minutes outside, dated at the first outside fix, and an entry after 3 minutes
 * inside, dated at the first inside fix. A tracker that slept inside and woke up outside records
 * only the entry now; its exit follows once it has stayed outside long enough.
 */
export function officeCrossings(
  action: PresenceTransitionAction,
): Array<{ kind: GpsOfficeCrossingKind; at: Date; fixId: string }> {
  switch (action.kind) {
    case 'confirm_entry':
    case 'confirm_entry_then_pending_exit':
      return [{ kind: 'entry', at: action.entryAt, fixId: action.entryFixId }]
    case 'confirm_exit':
      return [{ kind: 'exit', at: action.exitAt, fixId: action.exitFixId }]
    case 'none':
      return []
  }
}
