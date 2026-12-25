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
  /** The reader is on this trip, so someone else has to change it. */
  ownTrip: boolean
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
  /** The account may see salary-based amounts, so the form offers the pay preview. */
  canPreviewPay: boolean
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
/**
 * What one person would be paid for a trip as it stands in the form, before saving: the same
 * amounts payroll shows once it is saved. Minor units are tetri.
 */
export type BusinessTripPayPreviewPerson = {
  employeeId: string
  /** Salary agreement on the paid days; 'mixed' when it changes during the trip; null when none. */
  salaryKind: 'hourly' | 'monthly' | 'mixed' | null
  /** The person's trip days. */
  days: number
  /** Trip days with employment and a salary agreement; only these are paid. */
  paidDays: number
  /** Trip days outside a confirmed employment period: unpaid until employment is recorded. */
  daysWithoutEmployment: number
  /** Employed trip days without a salary agreement: unpaid until one is added. */
  daysWithoutSalary: number
  /** Paid days that are rest days in the person's schedule. */
  restDays: number
  /** Hourly salary: the 8 hour trip days, part of the salary. */
  dayPayMinor: number
  /** Fixed salary: the extra pay for rest days on the trip. */
  restDayPayMinor: number
  allowanceMinor: number
  travelSeconds: number
  travelAmountMinor: number
  totalMinor: number
}

/**
 * One person's days on one active trip, as attendance shows them (decision 16): company-local
 * dates, inclusive.
 */
export type BusinessTripRange = {
  title: string
  startDate: string
  endDate: string
}

export type CurrentBusinessTrip = {
  tripId: string
  title: string
  /** The stop the crew is at today. */
  stopLabel: string
  startDate: string
  endDate: string
}
