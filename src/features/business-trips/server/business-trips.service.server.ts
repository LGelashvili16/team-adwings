import '@tanstack/react-start/server-only'
import { and, eq, notInArray } from 'drizzle-orm'
import { db } from '#/db'
import {
  businessTrip,
  businessTripDrive,
  businessTripEvent,
  businessTripMember,
  businessTripStop,
} from '#/db/schema'
import { haversineMeters } from '#/features/gps/gps-geofence.rules'
import { planTravelLeg } from '#/features/gps/gps-travel.rules'
import { resolveRatesForMonth } from '#/features/payroll/rates/server/payroll-rates.timeline.server'
import { currentAccount } from '#/features/payroll/server/payroll-settings.repository.server'
import { getCompanyWorkday } from '#/features/scheduling/server/scheduling.service.server'
import { deliverNotificationBatch } from '#/features/notifications/server/notifications.service.server'
import { formatGeorgianDate } from '#/lib/date-format'
import { assertPermissions } from '#/lib/authorization/access'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import {
  currentAuthorization,
  hasPermission,
} from '#/lib/authorization/permissions'
import type { Permission } from '#/lib/authorization/permissions'
import { previewBusinessTripPay as previewPayroll } from '#/features/payroll/server/business-trip-pay-preview.server'
import {
  requestTravelRoute,
  requestTravelRouteLine,
  travelRouteProviders,
} from '#/server/integrations/routing.server'
import {
  memberDrives,
  requiredTripDrives,
  stopIndexOn,
  tripDriveKey,
  tripShapeIssue,
} from '../business-trips.rules'
import {
  businessTripIdSchema,
  businessTripSearchSchema,
  cancelBusinessTripSchema,
  correctTripDriveSchema,
  dailyAllowanceMinor,
  recalculateBusinessTripSchema,
  saveBusinessTripSchema,
  tripCandidateSearchSchema,
  tripRoutePreviewSchema,
} from '../business-trips.schemas'
import * as repository from './business-trips.repository.server'
import type {
  BusinessTripEventAction,
  BusinessTripRouteSource,
} from '#/db/schema/business-trips/business-trip.schema'
import type {
  TravelPlanRules,
  TravelPoint,
} from '#/features/gps/gps-travel.rules'
import type { Actor } from '#/lib/authorization/actor'
import type {
  SaveBusinessTripInput,
  TripOriginInput,
} from '../business-trips.schemas'
import type {
  BusinessTripCandidates,
  BusinessTripDefaults,
  BusinessTripDetail,
  BusinessTripPayPreviewPerson,
  BusinessTripList,
  BusinessTripRoutePreview,
  CurrentBusinessTrip,
} from '../business-trips.types'
import type { BusinessTripTransaction } from './business-trips.repository.server'

/** A refused trip change with a safe Georgian message. */
export class BusinessTripError extends Error {}

const OWN_TRIP_MESSAGE =
  'საკუთარი მივლინების შექმნა ან შეცვლა დაუშვებელია. მიმართეთ სხვა მენეჯერს.'
const CHANGED_MESSAGE =
  'მივლინება სხვამ შეცვალა. განაახლეთ გვერდი და სცადეთ ხელახლა.'

/**
 * Rechecks `business_trips.manage` from the stored account inside the transaction, so a revoked
 * grant or a suspended account stops working at once, whatever the session still says.
 */
async function authorize(
  tx: BusinessTripTransaction,
  actor: Actor | null,
  extra: readonly Permission[] = [],
) {
  if (!actor) throw new AuthorizationError()
  const { account, person } = await currentAccount(tx, actor.id)
  if (!account || account.state !== 'active' || person?.status === 'inactive')
    throw new AuthorizationError()
  const current = { ...actor, ...currentAuthorization(account) }
  assertPermissions(current, [
    'manage.access',
    'business_trips.manage',
    ...extra,
  ])
  return current
}

/** Trip days pay hours, a daily allowance and travel, so nobody records or changes their own. */
async function assertNotOwnTrip(
  tx: BusinessTripTransaction,
  actorId: string,
  members: readonly { employeeId: string }[],
) {
  const accounts = await repository.employeeAccounts(
    tx,
    members.map((member) => member.employeeId),
  )
  if (accounts.some((account) => account.userId === actorId))
    throw new BusinessTripError(OWN_TRIP_MESSAGE)
}

export async function listBusinessTrips(
  actor: Actor | null,
  input: unknown,
): Promise<BusinessTripList> {
  const search = businessTripSearchSchema.parse(input)
  return db.transaction(async (tx) => {
    await authorize(tx, actor)
    const result = await repository.listTrips(tx, search)
    return { ...result, pageSize: repository.BUSINESS_TRIP_PAGE_SIZE }
  })
}

export async function getBusinessTripDefaults(
  actor: Actor | null,
): Promise<BusinessTripDefaults> {
  return db.transaction(async (tx) => {
    const current = await authorize(tx, actor)
    const { date } = await getCompanyWorkday(new Date())
    const rates = await resolveRatesForMonth(tx, date.slice(0, 7))
    const office = await repository.currentOffice(tx)
    return {
      dailyAllowanceMinor: rates.rules.businessTrip.dailyAllowanceMinor,
      // Display only: the preview itself rechecks payroll access from the stored account.
      canPreviewPay: hasPermission(current, 'payroll.read.all'),
      today: date,
      officeSet: office !== null,
      office: office
        ? { latitude: office.latitude, longitude: office.longitude }
        : null,
    }
  })
}

export async function searchBusinessTripCandidates(
  actor: Actor | null,
  input: unknown,
): Promise<BusinessTripCandidates> {
  const search = tripCandidateSearchSchema.parse(input)
  return db.transaction(async (tx) => {
    const { id } = await authorize(tx, actor)
    return repository.searchCandidates(tx, search, id)
  })
}

/**
 * Road distance, drive time and line between two points, for the stop picker and the trip map.
 * Nothing is stored: saving the trip routes its drives again. Without any routing service the
 * straight line and the GPS travel speeds give the estimate, and no road line is drawn.
 */
export async function previewBusinessTripRoute(
  actor: Actor | null,
  input: unknown,
): Promise<BusinessTripRoutePreview> {
  const { from, to } = tripRoutePreviewSchema.parse(input)
  const month = await db.transaction(async (tx) => {
    await authorize(tx, actor)
    return (await getCompanyWorkday(new Date())).date.slice(0, 7)
  })
  const answer = await requestTravelRouteLine(travelRouteProviders(), from, to)
  if (answer)
    return {
      meters: answer.route.meters,
      seconds: answer.route.seconds,
      source: answer.provider,
      line: answer.line,
    }
  const estimate = await routeDrive(from, to, await travelRules(month))
  return { ...estimate, line: null }
}

export async function getBusinessTrip(
  actor: Actor | null,
  input: unknown,
): Promise<BusinessTripDetail> {
  const { tripId } = businessTripIdSchema.parse(input)
  return db.transaction(async (tx) => {
    const { id: actorId } = await authorize(tx, actor)
    const trip = await repository.readTrip(tx, tripId, false)
    if (!trip) throw new BusinessTripError('მივლინება ვერ მოიძებნა.')
    // One after the other: a transaction has a single connection, which runs one query at a time.
    const stops = await repository.readStops(tx, tripId)
    const members = await repository.readMembers(tx, tripId)
    const accounts = await repository.employeeAccounts(
      tx,
      members.map((member) => member.employeeId),
    )
    const drives = await repository.readDrives(tx, tripId)
    const history = await repository.readHistory(tx, tripId)
    const { timezone } = await getCompanyWorkday(new Date())
    // A null end is the trip's start: the office (shown as such) or its custom place.
    const labelOf = (stopId: string | null) =>
      stopId === null
        ? trip.originLabel
        : (stops.find((stop) => stop.id === stopId)?.label ?? null)
    return {
      id: trip.id,
      title: trip.title,
      startDate: trip.startDate,
      endDate: trip.endDate,
      status: trip.status,
      cancelReason: trip.cancelReason,
      cancelledAt: trip.cancelledAt?.toISOString() ?? null,
      revision: trip.revision,
      ownTrip: accounts.some((account) => account.userId === actorId),
      dailyAllowanceMinor: trip.dailyAllowanceMinor,
      origin: {
        kind: trip.originLabel === null ? 'office' : 'custom',
        label: trip.originLabel,
        latitude: trip.originLatitude,
        longitude: trip.originLongitude,
      },
      stops: stops.map((stop) => ({
        id: stop.id,
        label: stop.label,
        latitude: stop.latitude,
        longitude: stop.longitude,
        arrivalDate: stop.arrivalDate,
      })),
      members,
      drives: orderDrives(drives, stops).map((drive) => ({
        id: drive.id,
        fromStopId: drive.fromStopId,
        toStopId: drive.toStopId,
        fromLabel: labelOf(drive.fromStopId),
        toLabel: labelOf(drive.toStopId),
        meters: drive.routeMeters,
        seconds: drive.routeSeconds,
        source: drive.routeSource,
        checkedAt: drive.routeCheckedAt.toISOString(),
        manualReason: drive.manualReason,
      })),
      history: history.map((entry) => ({
        ...entry,
        createdAt: entry.createdAt.toISOString(),
      })),
      timezone,
    }
  })
}

/** Drives in travel order: from the office first, then by the position of their start. */
function orderDrives<
  T extends { fromStopId: string | null; toStopId: string | null },
>(drives: readonly T[], stops: readonly { id: string; position: number }[]) {
  const rank = (stopId: string | null, office: number) =>
    stopId === null
      ? office
      : (stops.find((stop) => stop.id === stopId)?.position ?? office)
  return [...drives].sort(
    (a, b) =>
      rank(a.fromStopId, -1) - rank(b.fromStopId, -1) ||
      rank(a.toStopId, 1000) - rank(b.toStopId, 1000),
  )
}

type RoutedDrive = {
  meters: number
  seconds: number
  source: BusinessTripRouteSource
}

/**
 * Road distance and drive time between two points (decision 6): our OSRM server, then Geoapify,
 * then the straight line times the road factor at the GPS travel speeds. Never inside a
 * transaction, so a slow provider holds no lock.
 */
async function routeDrive(
  from: TravelPoint,
  to: TravelPoint,
  rules: TravelPlanRules,
): Promise<RoutedDrive> {
  const answer = await requestTravelRoute(travelRouteProviders(), from, to)
  if (answer)
    return {
      meters: answer.route.meters,
      seconds: answer.route.seconds,
      source: answer.provider,
    }
  const straight = Math.round(
    haversineMeters(from.latitude, from.longitude, to.latitude, to.longitude),
  )
  const instant = new Date(0)
  const plan = planTravelLeg({
    from,
    to,
    straightLineMeters: straight,
    overrideMeters: null,
    route: null,
    departedAt: instant,
    arrivedAt: instant,
    // The buffer belongs to GPS legs; a planned trip drive is the road time alone.
    rules: { ...rules, bufferMinutes: 0 },
  })
  return {
    meters: plan.plannedMeters ?? straight,
    seconds: plan.plannedSeconds,
    source: 'computed',
  }
}

async function travelRules(month: string) {
  return db.transaction(
    async (tx) => (await resolveRatesForMonth(tx, month)).rules.gpsTravel,
  )
}

/** Trip facts kept in the history before and after a change. */
function snapshot(trip: {
  title: string
  originLabel: string | null
  startDate: string
  endDate: string
  dailyAllowanceMinor: number
  stops: readonly { label: string; arrivalDate: string }[]
  members: readonly {
    employeeId: string
    fullName: string
    startDate: string
    endDate: string
  }[]
}) {
  return {
    title: trip.title,
    origin: trip.originLabel ?? 'ოფისი',
    startDate: trip.startDate,
    endDate: trip.endDate,
    dailyAllowanceMinor: trip.dailyAllowanceMinor,
    stops: trip.stops.map((stop) => ({
      label: stop.label,
      arrivalDate: stop.arrivalDate,
    })),
    members: trip.members.map((member) => ({
      employeeId: member.employeeId,
      fullName: member.fullName,
      startDate: member.startDate,
      endDate: member.endDate,
    })),
  }
}

async function writeEvent(
  tx: BusinessTripTransaction,
  values: {
    tripId: string
    actorId: string
    action: BusinessTripEventAction
    reason: string
    before: unknown
    after: unknown
  },
) {
  await tx.insert(businessTripEvent).values(values)
}

/**
 * The point a trip's drives start from and return to (decision 20). A custom place is taken as
 * given. The office keeps the point an office trip was saved with, so a later office move does not
 * reroute it (decision 13); a new office trip, or one switched back from a custom start, takes the
 * current office.
 */
async function resolveOrigin(
  actor: Actor,
  origin: TripOriginInput,
  before: {
    originLabel: string | null
    originOfficeVersion: number | null
    originLatitude: number
    originLongitude: number
  } | null,
) {
  if (origin.kind === 'custom')
    return {
      version: null,
      label: origin.label,
      latitude: origin.latitude,
      longitude: origin.longitude,
    }
  if (
    before &&
    before.originLabel === null &&
    before.originOfficeVersion !== null
  )
    return {
      version: before.originOfficeVersion,
      label: null,
      latitude: before.originLatitude,
      longitude: before.originLongitude,
    }
  const office = await db.transaction(async (tx) => {
    await authorize(tx, actor)
    return repository.currentOffice(tx)
  })
  if (!office)
    throw new BusinessTripError(
      'ჯერ მონიშნეთ ოფისი სამუშაოების რუკაზე ან აირჩიეთ სხვა გასვლის ადგილი.',
    )
  return { ...office, label: null }
}

/**
 * The routes a save needs, worked out before its transaction (shared with the pay preview): the
 * trip as stored (for an edit), its start, its stops with the ones kept unchanged, every drive the
 * people make, the stored drives still valid and the newly routed ones. A drive between two
 * unchanged points keeps its stored route, a hand correction included.
 */
async function planTripDrives(actor: Actor, data: SaveBusinessTripInput) {
  const form = data.trip
  const editedTripId = data.tripId ?? null
  const expectedRevision = data.revision ?? 0
  // Read without locks to plan the routes; the revision check below proves nothing changed since.
  const before = editedTripId
    ? await db.transaction(async (tx) => {
        await authorize(tx, actor)
        const trip = await repository.readTrip(tx, editedTripId, false)
        if (!trip) throw new BusinessTripError('მივლინება ვერ მოიძებნა.')
        if (trip.status !== 'active')
          throw new BusinessTripError('გაუქმებული მივლინება აღარ იცვლება.')
        if (trip.revision !== expectedRevision)
          throw new BusinessTripError(CHANGED_MESSAGE)
        return {
          trip,
          stops: await repository.readStops(tx, trip.id),
          drives: await repository.readDrives(tx, trip.id),
          members: await repository.readMembers(tx, trip.id),
        }
      })
    : null
  const office = await resolveOrigin(actor, form.origin, before?.trip ?? null)
  // A moved start drops the stored drives to and from it; the stops' own drives stay.
  const originMoved =
    before !== null &&
    (before.trip.originLatitude !== office.latitude ||
      before.trip.originLongitude !== office.longitude)

  // A kept stop keeps its id, and with it its drives, only while its place is unchanged.
  const plannedStops = form.stops.map((stop, index) => {
    const kept = stop.id
      ? before?.stops.find(
          (existing) =>
            existing.id === stop.id &&
            existing.latitude === stop.latitude &&
            existing.longitude === stop.longitude,
        )
      : undefined
    return {
      ...stop,
      ref: kept?.id ?? `new:${index}`,
      keptId: kept?.id ?? null,
    }
  })
  const required = requiredTripDrives(
    plannedStops.map((stop) => ({
      id: stop.ref,
      arrivalDate: stop.arrivalDate,
    })),
    form.members,
  )
  const pointOf = (ref: string | null): TravelPoint => {
    if (ref === null)
      return { latitude: office.latitude, longitude: office.longitude }
    const stop = plannedStops.find((candidate) => candidate.ref === ref)
    if (!stop) throw new BusinessTripError('ადგილი ვერ მოიძებნა.')
    return { latitude: stop.latitude, longitude: stop.longitude }
  }
  const storedByKey = new Map(
    (before?.drives ?? [])
      .filter(
        (drive) =>
          !originMoved ||
          (drive.fromStopId !== null && drive.toStopId !== null),
      )
      .map((drive) => [tripDriveKey(drive.fromStopId, drive.toStopId), drive]),
  )
  const routed = new Map<string, RoutedDrive>()
  const rules = await travelRules(form.startDate.slice(0, 7))
  for (const drive of required) {
    const key = tripDriveKey(drive.fromStopId, drive.toStopId)
    if (storedByKey.has(key)) continue
    routed.set(
      key,
      await routeDrive(
        pointOf(drive.fromStopId),
        pointOf(drive.toStopId),
        rules,
      ),
    )
  }
  return {
    editedTripId,
    expectedRevision,
    before,
    office,
    plannedStops,
    required,
    storedByKey,
    routed,
  }
}

/**
 * Creates a trip, or saves an edit of an active one (decisions 9 to 13 and 19). The drives the
 * people make are routed before the transaction; a drive between two unchanged points keeps its
 * stored route. Inside the transaction the trip and the people's employee rows are locked, the
 * revision and permission are rechecked, double bookings and approved leave are refused, and the
 * history row is written with the change.
 */
export async function saveBusinessTrip(actor: Actor | null, input: unknown) {
  if (!actor) throw new AuthorizationError()
  const data = saveBusinessTripSchema.parse(input)
  const form = data.trip
  const allowanceMinor = dailyAllowanceMinor(form.dailyAllowance)

  const {
    editedTripId,
    expectedRevision,
    before,
    office,
    plannedStops,
    required,
    storedByKey,
    routed,
  } = await planTripDrives(actor, data)

  return db.transaction(async (tx) => {
    await authorize(tx, actor)
    if (editedTripId) {
      const locked = await repository.readTrip(tx, editedTripId, true)
      if (
        !locked ||
        locked.status !== 'active' ||
        locked.revision !== expectedRevision
      )
        throw new BusinessTripError(CHANGED_MESSAGE)
    }
    // The people before the edit count too: taking oneself off a trip also changes one's own pay.
    await assertNotOwnTrip(tx, actor.id, [
      ...(before?.members ?? []),
      ...form.members,
    ])
    const issue = tripShapeIssue(form)
    if (issue) throw new BusinessTripError(issue)

    const people = await repository.lockEmployees(
      tx,
      form.members.map((member) => member.employeeId),
    )
    const keptPeople = new Set(
      before?.members.map((member) => member.employeeId),
    )
    for (const member of form.members) {
      const person = people.find((row) => row.id === member.employeeId)
      if (!person) throw new BusinessTripError('თანამშრომელი ვერ მოიძებნა.')
      // Someone already on the trip stays even if they left the company since.
      if (person.status !== 'active' && !keptPeople.has(person.id))
        throw new BusinessTripError(
          `${person.fullName} აქტიური თანამშრომელი არ არის.`,
        )
    }
    const nameOf = (employeeId: string) =>
      people.find((row) => row.id === employeeId)?.fullName ?? ''
    await repository.lockLeaveOfUsers(
      tx,
      people.map((person) => person.userId),
    )

    const tripClash = (
      await repository.findTripConflicts(tx, form.members, editedTripId)
    ).at(0)
    if (tripClash)
      throw new BusinessTripError(
        `${nameOf(tripClash.employeeId)} ამ დღეებში სხვა მივლინებაშია: ${tripClash.title}.`,
      )
    const leaveClash = (
      await repository.findLeaveConflicts(
        tx,
        form.members.flatMap((member) => {
          const person = people.find((row) => row.id === member.employeeId)
          return person
            ? [
                {
                  userId: person.userId,
                  startDate: member.startDate,
                  endDate: member.endDate,
                },
              ]
            : []
        }),
      )
    ).at(0)
    if (leaveClash) {
      const person = people.find((row) => row.userId === leaveClash.userId)
      throw new BusinessTripError(
        `${person?.fullName ?? 'თანამშრომელს'} ამ დღეებში დადასტურებული შვებულება ან გაცდენა აქვს. ჯერ შეცვალეთ ის.`,
      )
    }

    const values = {
      title: form.title,
      startDate: form.startDate,
      endDate: form.endDate,
      dailyAllowanceMinor: allowanceMinor,
      originOfficeVersion: office.version,
      originLabel: office.label,
      originLatitude: office.latitude,
      originLongitude: office.longitude,
    }
    let tripId: string
    if (editedTripId) {
      tripId = editedTripId
      await tx
        .update(businessTrip)
        .set({ ...values, revision: expectedRevision + 1 })
        .where(eq(businessTrip.id, tripId))
    } else {
      const created = await tx
        .insert(businessTrip)
        .values({ ...values, createdBy: actor.id })
        .returning({ id: businessTrip.id })
      tripId = created[0].id
    }

    // Stops: drop the ones not kept (their drives go with them), update the kept, insert the new.
    const keptIds = plannedStops.flatMap((stop) =>
      stop.keptId ? [stop.keptId] : [],
    )
    if (editedTripId)
      await tx
        .delete(businessTripStop)
        .where(
          and(
            eq(businessTripStop.tripId, tripId),
            keptIds.length > 0
              ? notInArray(businessTripStop.id, keptIds)
              : undefined,
          ),
        )
    const idOfRef = new Map<string, string>()
    for (const [position, stop] of plannedStops.entries()) {
      if (stop.keptId) {
        await tx
          .update(businessTripStop)
          .set({ position, label: stop.label, arrivalDate: stop.arrivalDate })
          .where(eq(businessTripStop.id, stop.keptId))
        idOfRef.set(stop.ref, stop.keptId)
        continue
      }
      const inserted = await tx
        .insert(businessTripStop)
        .values({
          tripId,
          position,
          label: stop.label,
          latitude: stop.latitude,
          longitude: stop.longitude,
          arrivalDate: stop.arrivalDate,
        })
        .returning({ id: businessTripStop.id })
      idOfRef.set(stop.ref, inserted[0].id)
    }
    const resolve = (ref: string | null) => {
      if (ref === null) return null
      const id = idOfRef.get(ref)
      if (!id) throw new BusinessTripError('ადგილი ვერ მოიძებნა.')
      return id
    }

    // Drives: remove the ones no longer used first (a moved start frees its keys), keep the
    // stored ones still needed and add the newly routed ones.
    const keptDriveIds = required.flatMap((drive) => {
      const stored = storedByKey.get(
        tripDriveKey(drive.fromStopId, drive.toStopId),
      )
      return stored ? [stored.id] : []
    })
    await tx
      .delete(businessTripDrive)
      .where(
        and(
          eq(businessTripDrive.tripId, tripId),
          keptDriveIds.length > 0
            ? notInArray(businessTripDrive.id, keptDriveIds)
            : undefined,
        ),
      )
    const now = new Date()
    for (const drive of required) {
      const key = tripDriveKey(drive.fromStopId, drive.toStopId)
      if (storedByKey.has(key)) continue
      const route = routed.get(key)
      if (!route) throw new BusinessTripError(CHANGED_MESSAGE)
      await tx.insert(businessTripDrive).values({
        tripId,
        fromStopId: resolve(drive.fromStopId),
        toStopId: resolve(drive.toStopId),
        routeMeters: route.meters,
        routeSeconds: route.seconds,
        routeSource: route.source,
        routeCheckedAt: now,
      })
    }

    // People: replace the set; the history keeps who was on the trip before.
    await tx
      .delete(businessTripMember)
      .where(eq(businessTripMember.tripId, tripId))
    await tx.insert(businessTripMember).values(
      form.members.map((member) => ({
        tripId,
        employeeId: member.employeeId,
        startDate: member.startDate,
        endDate: member.endDate,
      })),
    )

    await notifyTripMembers(tx, {
      tripId,
      revision: editedTripId ? expectedRevision + 1 : 0,
      title: form.title,
      actorId: actor.id,
      before: before?.members ?? [],
      after: form.members,
    })
    await writeEvent(tx, {
      tripId,
      actorId: actor.id,
      action: editedTripId ? 'updated' : 'created',
      reason: editedTripId ? 'მივლინება შეიცვალა' : 'მივლინება შეიქმნა',
      before: before
        ? snapshot({
            ...before.trip,
            stops: before.stops,
            members: before.members,
          })
        : null,
      after: snapshot({
        ...values,
        stops: form.stops,
        members: form.members.map((member) => ({
          ...member,
          fullName: nameOf(member.employeeId),
        })),
      }),
    })
    return { tripId }
  })
}

/**
 * What each person would be paid for the trip as it stands in the form, before saving
 * (task list section 8). The drives are planned like a save: unchanged ones keep their stored
 * route and correction, new ones are routed now but not stored. Pay comes from the payroll rule
 * live salaries use, so the preview and the salary agree. It shows salary-based amounts, so it
 * needs `payroll.read.all` besides `business_trips.manage`.
 */
export async function previewBusinessTripPay(
  actor: Actor | null,
  input: unknown,
): Promise<BusinessTripPayPreviewPerson[]> {
  if (!actor) throw new AuthorizationError()
  const data = saveBusinessTripSchema.parse(input)
  const form = data.trip
  await db.transaction((tx) => authorize(tx, actor, ['payroll.read.all']))
  const issue = tripShapeIssue(form)
  if (issue) throw new BusinessTripError(issue)
  if (form.members.length === 0) return []
  const plan = await planTripDrives(actor, data)
  const labelOf = (ref: string | null) =>
    ref === null
      ? plan.office.label
      : (plan.plannedStops.find((stop) => stop.ref === ref)?.label ?? null)
  const stopRefs = plan.plannedStops.map((stop) => ({
    id: stop.ref,
    arrivalDate: stop.arrivalDate,
  }))
  const people = form.members.map((member) => ({
    employeeId: member.employeeId,
    trip: {
      tripId: plan.editedTripId ?? 'preview',
      title: form.title,
      startDate: member.startDate,
      endDate: member.endDate,
      dailyAllowanceMinor: dailyAllowanceMinor(form.dailyAllowance),
      drives: memberDrives(stopRefs, member).flatMap((drive) => {
        const key = tripDriveKey(drive.fromStopId, drive.toStopId)
        const stored = plan.storedByKey.get(key)
        const route = stored
          ? {
              meters: stored.routeMeters,
              seconds: stored.routeSeconds,
              source: stored.routeSource,
            }
          : plan.routed.get(key)
        return route
          ? [
              {
                date: drive.date,
                fromLabel: labelOf(drive.fromStopId),
                toLabel: labelOf(drive.toStopId),
                ...route,
              },
            ]
          : []
      }),
    },
  }))
  return db.transaction(async (tx) => {
    await authorize(tx, actor, ['payroll.read.all'])
    const workday = await getCompanyWorkday(new Date(), tx)
    return previewPayroll(tx, {
      people,
      timezone: workday.timezone,
      today: workday.date,
    })
  })
}

type TripMemberDates = {
  employeeId: string
  startDate: string
  endDate: string
}
/**
 * Tells each person what a trip save or cancellation changed for them: added, taken off, their
 * own dates moved, or the whole trip cancelled. People whose part is unchanged hear nothing, so
 * an HR edit to stops or the allowance does not notify the whole crew. The clock card shows the
 * trip on its days, so these notices carry dates instead of a link.
 */
async function notifyTripMembers(
  tx: BusinessTripTransaction,
  change: {
    tripId: string
    revision: number
    title: string
    actorId: string
    before: readonly TripMemberDates[]
    after: readonly TripMemberDates[]
    /** Present when the trip is cancelled; empty when HR gave no reason. */
    cancelReason?: string
  },
) {
  const accounts = new Map(
    (
      await repository.employeeAccounts(tx, [
        ...new Set(
          [...change.before, ...change.after].map((item) => item.employeeId),
        ),
      ])
    ).map((row) => [row.id, row.userId]),
  )
  const dates = (member: TripMemberDates) =>
    `${formatGeorgianDate(member.startDate)} - ${formatGeorgianDate(member.endDate)}`
  const messages = []
  for (const member of change.after) {
    const previous = change.before.find(
      (item) => item.employeeId === member.employeeId,
    )
    if (
      previous &&
      previous.startDate === member.startDate &&
      previous.endDate === member.endDate
    )
      continue
    messages.push({
      employeeId: member.employeeId,
      kind: previous ? 'dates' : 'added',
      title: previous
        ? 'მივლინების თარიღები შეიცვალა'
        : 'მივლინებაში დაგამატეს',
      body: `${change.title}. ${dates(member)}. მივლინების დღეებში სამუშაოს დაწყება არ არის საჭირო.`,
    })
  }
  for (const member of change.before) {
    if (change.after.some((item) => item.employeeId === member.employeeId))
      continue
    const cancelled = change.cancelReason !== undefined
    messages.push({
      employeeId: member.employeeId,
      kind: cancelled ? 'cancelled' : 'removed',
      title: cancelled ? 'მივლინება გაუქმდა' : 'მივლინებიდან ამოგიღეს',
      body: `${change.title}. ${dates(member)}. ამ დღეებში სამუშაოს დაწყებას ჩვეულებრივ აღრიცხავთ.${
        change.cancelReason ? ` ${change.cancelReason}` : ''
      }`,
    })
  }
  await deliverNotificationBatch(
    tx,
    messages.flatMap((message) => {
      const userId = accounts.get(message.employeeId)
      return userId
        ? [
            {
              eventKey: `business-trip:${change.tripId}:${change.revision}:${message.kind}`,
              recipientIds: [userId],
              actorId: change.actorId,
              title: message.title,
              body: message.body.slice(0, 2000),
            },
          ]
        : []
    }),
  )
}

/** Locks an active trip the actor is not on and checks the revision the page was loaded with. */
async function lockActiveTrip(
  tx: BusinessTripTransaction,
  actorId: string,
  tripId: string,
  revision: number,
) {
  const trip = await repository.readTrip(tx, tripId, true)
  if (!trip) throw new BusinessTripError('მივლინება ვერ მოიძებნა.')
  if (trip.status !== 'active')
    throw new BusinessTripError('გაუქმებული მივლინება აღარ იცვლება.')
  if (trip.revision !== revision) throw new BusinessTripError(CHANGED_MESSAGE)
  await assertNotOwnTrip(tx, actorId, await repository.readMembers(tx, trip.id))
  return trip
}

/**
 * Recorded when HR cancels a trip or corrects a drive without a reason: the database needs a 5 to
 * 500 character reason on a cancelled trip, a manual drive and their history rows, and this note
 * says plainly that none was given.
 */
const NO_REASON_NOTE = 'მიზეზი არ მიუთითებია.'

/** Cancels a trip, with an optional reason (decision 15); it then pays nothing and cannot be edited. */

export async function cancelBusinessTrip(actor: Actor | null, input: unknown) {
  const data = cancelBusinessTripSchema.parse(input)
  const reason = data.reason || NO_REASON_NOTE
  return db.transaction(async (tx) => {
    const authorized = await authorize(tx, actor)
    const trip = await lockActiveTrip(
      tx,
      authorized.id,
      data.tripId,
      data.revision,
    )
    await tx
      .update(businessTrip)
      .set({
        status: 'cancelled',
        cancelReason: reason,
        cancelledAt: new Date(),
        revision: trip.revision + 1,
      })
      .where(eq(businessTrip.id, trip.id))
    await notifyTripMembers(tx, {
      tripId: trip.id,
      revision: trip.revision + 1,
      title: trip.title,
      actorId: authorized.id,
      before: await repository.readMembers(tx, trip.id),
      after: [],
      cancelReason: data.reason,
    })
    await writeEvent(tx, {
      tripId: trip.id,
      actorId: authorized.id,
      action: 'cancelled',
      reason,
      before: { status: 'active' },
      after: { status: 'cancelled' },
    })
    return { tripId: trip.id }
  })
}

/**
 * Routes every drive again (decision 13): **მარშრუტის გადათვლა**. An office trip moves to the
 * current office; a custom start (decision 20) stays. HR's manual corrections stay as they are.
 * Routing runs before the transaction.
 */
export async function recalculateBusinessTrip(
  actor: Actor | null,
  input: unknown,
) {
  const data = recalculateBusinessTripSchema.parse(input)
  const plan = await db.transaction(async (tx) => {
    const { id: actorId } = await authorize(tx, actor)
    const trip = await repository.readTrip(tx, data.tripId, false)
    if (!trip) throw new BusinessTripError('მივლინება ვერ მოიძებნა.')
    if (trip.revision !== data.revision)
      throw new BusinessTripError(CHANGED_MESSAGE)
    // Refused before asking the routing service; the write below checks again under the lock.
    await assertNotOwnTrip(
      tx,
      actorId,
      await repository.readMembers(tx, trip.id),
    )
    return {
      trip,
      office: await repository.currentOffice(tx),
      stops: await repository.readStops(tx, trip.id),
      drives: await repository.readDrives(tx, trip.id),
    }
  })
  // An office trip moves to the current office; a custom start stays where HR put it.
  const customStart = plan.trip.originLabel !== null
  if (!customStart && !plan.office)
    throw new BusinessTripError('ოფისი სამუშაოების რუკაზე მონიშნული არ არის.')
  const office =
    customStart || !plan.office
      ? {
          version: plan.trip.originOfficeVersion,
          latitude: plan.trip.originLatitude,
          longitude: plan.trip.originLongitude,
        }
      : plan.office
  const pointOf = (stopId: string | null): TravelPoint => {
    if (stopId === null)
      return { latitude: office.latitude, longitude: office.longitude }
    const stop = plan.stops.find((candidate) => candidate.id === stopId)
    if (!stop) throw new BusinessTripError('ადგილი ვერ მოიძებნა.')
    return { latitude: stop.latitude, longitude: stop.longitude }
  }
  const rules = await travelRules(plan.trip.startDate.slice(0, 7))
  const rerouted = new Map<string, RoutedDrive>()
  for (const drive of plan.drives) {
    if (drive.routeSource === 'manual') continue
    rerouted.set(
      drive.id,
      await routeDrive(
        pointOf(drive.fromStopId),
        pointOf(drive.toStopId),
        rules,
      ),
    )
  }

  return db.transaction(async (tx) => {
    const authorized = await authorize(tx, actor)
    const trip = await lockActiveTrip(
      tx,
      authorized.id,
      data.tripId,
      data.revision,
    )
    const now = new Date()
    for (const [driveId, route] of rerouted) {
      await tx
        .update(businessTripDrive)
        .set({
          routeMeters: route.meters,
          routeSeconds: route.seconds,
          routeSource: route.source,
          routeCheckedAt: now,
        })
        .where(
          and(
            eq(businessTripDrive.id, driveId),
            eq(businessTripDrive.tripId, trip.id),
          ),
        )
    }
    await tx
      .update(businessTrip)
      .set({
        originOfficeVersion: office.version,
        originLatitude: office.latitude,
        originLongitude: office.longitude,
        revision: trip.revision + 1,
      })
      .where(eq(businessTrip.id, trip.id))
    await writeEvent(tx, {
      tripId: trip.id,
      actorId: authorized.id,
      action: 'route_recalculated',
      reason: 'მარშრუტი ხელახლა გამოითვალა',
      before: {
        drives: plan.drives.map((drive) => ({
          id: drive.id,
          meters: drive.routeMeters,
          seconds: drive.routeSeconds,
          source: drive.routeSource,
        })),
      },
      after: {
        drives: [...rerouted].map(([id, route]) => ({ id, ...route })),
      },
    })
    return { tripId: trip.id }
  })
}

/** HR's own distance and drive time for one drive, with an optional reason (decision 14). */
export async function correctBusinessTripDrive(
  actor: Actor | null,
  input: unknown,
) {
  const data = correctTripDriveSchema.parse(input)
  const reason = data.reason || NO_REASON_NOTE
  return db.transaction(async (tx) => {
    const authorized = await authorize(tx, actor)
    const trip = await lockActiveTrip(
      tx,
      authorized.id,
      data.tripId,
      data.revision,
    )
    const drive = (await repository.readDrives(tx, trip.id)).find(
      (candidate) => candidate.id === data.driveId,
    )
    if (!drive) throw new BusinessTripError('მონაკვეთი ვერ მოიძებნა.')
    const meters = Math.round(data.distanceKm * 1000)
    const seconds = data.minutes * 60
    await tx
      .update(businessTripDrive)
      .set({
        routeMeters: meters,
        routeSeconds: seconds,
        routeSource: 'manual',
        routeCheckedAt: new Date(),
        manualReason: reason,
      })
      .where(eq(businessTripDrive.id, drive.id))
    await tx
      .update(businessTrip)
      .set({ revision: trip.revision + 1 })
      .where(eq(businessTrip.id, trip.id))
    await writeEvent(tx, {
      tripId: trip.id,
      actorId: authorized.id,
      action: 'drive_corrected',
      reason,
      before: {
        driveId: drive.id,
        meters: drive.routeMeters,
        seconds: drive.routeSeconds,
        source: drive.routeSource,
      },
      after: { driveId: drive.id, meters, seconds, source: 'manual' },
    })
    return { tripId: trip.id }
  })
}

/**
 * The signed-in person's trip today, for the clock card banner (decision 18); null when they are
 * not on a trip. Self-service: the subject is the authenticated account.
 */
export async function getOwnCurrentBusinessTrip(
  actor: Actor | null,
): Promise<CurrentBusinessTrip | null> {
  if (!actor) throw new AuthorizationError()
  const { date } = await getCompanyWorkday(new Date())
  const trip = await repository.readTripOfUserOn(db, actor.id, date)
  if (!trip) return null
  const stop = trip.stops.at(stopIndexOn(trip.stops, date))
  return {
    tripId: trip.tripId,
    title: trip.title,
    stopLabel: stop?.label ?? '',
    startDate: trip.startDate,
    endDate: trip.endDate,
  }
}
