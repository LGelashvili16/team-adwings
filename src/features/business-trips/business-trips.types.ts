import type {
  BusinessTripEventAction,
  BusinessTripRouteSource,
  BusinessTripStatus,
} from '#/db/schema/business-trips/business-trip.schema'
import type { Role } from '#/lib/authorization/permissions'

/** One row of the trip list. */
export type BusinessTripListItem = {
  id: string
  title: string
  startDate: string
  endDate: string
  status: BusinessTripStatus
  /** Stop names in order. */
  stopLabels: string[]
  memberCount: number
  dailyAllowanceMinor: number
}

export type BusinessTripList = {
  records: BusinessTripListItem[]
  total: number
  page: number
  pageSize: number
}

export type BusinessTripStop = {
  id: string
  label: string
  latitude: number
  longitude: number
  arrivalDate: string
}

export type BusinessTripMember = {
  employeeId: string
  fullName: string
  startDate: string
  endDate: string
}

/** One stored drive with the names of its ends; a null stop is the office. */
export type BusinessTripDrive = {
  id: string
  fromStopId: string | null
  toStopId: string | null
  fromLabel: string | null
  toLabel: string | null
  meters: number
  seconds: number
  source: BusinessTripRouteSource
  checkedAt: string
  manualReason: string
}

export type BusinessTripHistoryEntry = {
  id: string
  action: BusinessTripEventAction
  reason: string
  actorName: string
  createdAt: string
}

/** Everything the edit page shows. No pay amounts: those need salary access and live in payroll. */
export type BusinessTripDetail = {
  id: string
  title: string
  startDate: string
  endDate: string
  status: BusinessTripStatus
  cancelReason: string
  cancelledAt: string | null
  revision: number
  dailyAllowanceMinor: number
  /** Where the drives start and end: the office (label null) or a custom place (decision 20). */
  origin: {
    kind: 'office' | 'custom'
    label: string | null
    latitude: number
    longitude: number
  }
  stops: BusinessTripStop[]
  members: BusinessTripMember[]
  drives: BusinessTripDrive[]
  history: BusinessTripHistoryEntry[]
  /** Company timezone the history times are shown in. */
  timezone: string
}

/** What a new trip starts with. */
export type BusinessTripDefaults = {
  /** Daily money of the rate rules in force for the current month. */
  dailyAllowanceMinor: number
  /** Company-local date today, the default first day. */
  today: string
  /** The office is set on the jobs map; without it no drive can be routed. */
  officeSet: boolean
  /** The current office, the default start of a new trip; null before it is set. */
  office: { latitude: number; longitude: number } | null
}

/** An active employee HR can put on a trip, with what helps tell people apart. */
export type BusinessTripCandidate = {
  employeeId: string
  fullName: string
  jobTitle: string | null
  roles: Role[]
}

export type BusinessTripCandidates = {
  items: BusinessTripCandidate[]
  /** Every match of the search and roles; the list shows at most the first 50. */
  total: number
}

/** A previewed road route between two points, with its line when a routing service gave one. */
export type BusinessTripRoutePreview = {
  meters: number
  seconds: number
  source: BusinessTripRouteSource
  /** `[longitude, latitude]` points along the road; null for the straight-line estimate. */
  line: Array<[number, number]> | null
}

/** The signed-in employee's trip today, for the clock card banner (decision 18). */
export type CurrentBusinessTrip = {
  tripId: string
  title: string
  /** The stop the crew is at today. */
  stopLabel: string
  startDate: string
  endDate: string
}
