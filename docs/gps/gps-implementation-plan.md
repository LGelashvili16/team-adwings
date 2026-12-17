# Team Adwings GPS implementation plan

Status: planned work, not implemented unless explicitly marked complete below.
Updated: 2026-12-10. Server-side zone detection in section 6 was delivered with
the payroll GPS work: the `gps:geofence-presence` task records per-device, per-job
presence and zone visits, and payroll prices them as a separate counter that HR
approves. GPS never clocks anyone in or out. See the
[GPS counter](../payroll/payroll.md#gps-counter).

This document preserves the agreed next steps for permanent GPS storage, device
management, live tracking, telemetry inspection, and automatic geofence presence
updates for work marked on the jobs map. It is a delivery checklist, not a claim
that database tables, routes, or automatic status changes already exist.

For the existing worker, Docker commands, protocol selection, recordings, and
replay, see [GPS receiver](gps-receiver.md). All future product screens and
validation messages must follow the Georgian language requirements and
[UI design guidelines](../standards/ui-design-guidelines.md).

## Current implementation and hardware evidence

- [x] Independent Dockerized TCP receiver with interchangeable JT808, Watch, and
      H02 decoder strategies, plus automatic recognition and raw capture modes.
- [x] Per-connection stream buffering, validation, controlled replies, private
      rotating JSONL recordings, and offline replay.
- [x] Physical TK905-4G confirmed to register with JT808 (`0100`), authenticate
      (`0102`, `authenticated=true`), and send valid positions (`0200`, `valid=true`).
- [x] Add regression coverage for the legacy one-byte JT808 heartbeat inferred
      from the observed 16-byte packets rejected as `invalid_heartbeat`. The legacy
      decoder accepts exactly zero or one body byte after normal frame validation.
      The extra byte stays uninterpreted and remains available in the raw journal.
- [x] Confirm that the physical TK905-4G sends authenticated `0002` heartbeats
      that the production receiver accepts, with valid positions afterward and
      on reconnect.
- [ ] Verify the matching `8001` success reply in the live private journal.

- [x] Verify the physical TK905-4G in production PostgreSQL mode. The device
      authenticated, and valid fixes appeared on the map and in location history.

## 1. Permanent data storage

- [x] Add the JT808 device registry, position history, and registry audit tables
      with a generated migration. Verify against disposable PostgreSQL.
- [x] For the initial position flow, commit authenticated reports before sending
      success replies, deduplicate exact frames, and select the latest valid fix
      by device time. Preserve server receipt time separately.
- [ ] Add general message/connection persistence, durable backlog recovery, and
      historical journal import.

- [ ] Add feature-owned Drizzle schemas, constraints, indexes, reviewed migrations,
      and shared Zod contracts for the following records:

| Record     | Responsibility                                                                                                                                       |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Device     | Stable internal ID, website display name, protocol, exact reported identifier, normalized identity, enabled status, configuration, and last contact. |
| Connection | Device where identified, connection/disconnection times, peer metadata with restricted access, and disconnect reason.                                |
| Message    | Device, connection, message type, device timestamp, server receipt timestamp, decoder version, decoding outcome, and validated telemetry.            |
| Position   | Source message, device, coordinates, validity, speed, direction, altitude, and supported additional fields.                                          |

- [x] Preserve position fix time and server receipt time as separate UTC
      instants. The receiver interprets device time using its configured UTC offset.
- [ ] Deduplicate retransmitted reports without discarding evidence of repeated
      delivery. A protocol sequence number alone is not globally unique across
      reconnects, wraparound, and devices.
- [ ] Persist accepted messages before acknowledging them. Define recovery during
      database outages using a bounded durable backlog; do not silently rotate away
      unprocessed records or report a successful database save before commit.
- [x] Select the latest valid position by fix time so a delayed older position
      does not replace a newer fix. Track the latest server contact separately.
- [ ] Show the latest location report, including an invalid report, separately
      from the latest contact and the latest valid fix.
- [x] Use deterministic ordering and bounded queries for maps and location
      history, with device/time indexes for position reads.

## 2. Device registration and naming from the website

- [x] Let authorized users register a JT808 tracker by reported identifier,
      name and rename it, and enable or disable it from the website.
- [x] Keep a stable internal device ID so renaming or updating configuration never
      detaches historical data. Prevent duplicate identities with database constraints.
- [x] Match the registered identifier and the wire identifier without leading-zero
      padding. Preserve both forms in their respective registry and journal records.
- [ ] Configure expected reporting interval and timestamp interpretation per
      device where needed. Record configuration changes in the application audit log.
- [x] Use the database registry for JT808 admission when database mode is enabled.
      Website changes take effect without a container restart.
- [ ] Provide a restricted discovery view for unknown devices with bounded
      retention. Do not silently create trusted devices or assign them to employees.
- [x] Keep device identifiers separate from authentication credentials. JT808
      authentication uses a per-device token derived from the receiver secret.

## 3. Additional telemetry and decoder support

- [x] Decode the TK905-4G JT808 battery percentage where the BSJ extension reports
      it, persist it with the source position, and show the latest reading with
      its timestamp and a color-coded battery fill.
- [ ] Verify the percentage against a fresh report from the physical TK905-4G.
- [x] Decode, store, and display standard JT808 satellite count, cellular signal,
      and odometer data when the position report carries those fields.
- [ ] Verify which optional fields the deployed TK905-4G firmware transmits.

- [ ] Keep frequently queried common fields structured and protocol-specific data
      in a validated JSONB object associated with its source message.
- [ ] Inspect real device extensions and implement supported battery, satellites,
      cellular signal, alarm flags, charging/power, mileage, and other reported data.
      Do not claim support for fields the device has not actually transmitted.
- [x] Show missing battery and numeric telemetry as unknown. Preserve valid
      zero readings.
- [ ] Preserve unsupported messages and extension items in restricted diagnostic
      storage, with decoder version and clear errors, so they can be reprocessed.
- [ ] Separate raw diagnostic retention from normalized telemetry retention.
      Raw captures can include protocol credentials and must not become public or
      general-purpose audit logs. Keep secrets out of ordinary application logs.
- [ ] Extend fixture tests for each supported packet variant, including the
      observed heartbeat issue, checksums, lengths, time interpretation, and replies.

## 4. Protected GPS inspection area

- `/manage/gps`: device map and searchable device panel.
- `/manage/gps/$deviceId`: device summary, telemetry, latest connection
  diagnostics, and recorded location history.

- [x] Enforce `gps.read` and `gps.manage` as appropriate on current GPS routes
      and server operations, including the Jobs Map GPS layer.
- [x] Build the map and device panel with debounced server-side search and
      validated URL search parameters. The paginated table was superseded by
      the map and device panel.
- [x] Show the device name, last contact, latest valid location, fix age on
      the map, supported telemetry, and the latest recorded decoding error.
- [ ] Show connection state independently of fix freshness and registry status.
- [ ] Provide paginated message inspection with type, timestamps, decoding outcome,
      and decoded fields. Restrict raw packet inspection separately.
- [x] Show the latest registration request, successful authentication, heartbeat,
      and decode error on the device details page. Store one timestamp per kind
      and attribute decode errors only after authentication on the same connection.
- [x] Show the battery in the device directory and the latest position telemetry
      in the device summary. Open the latest recorded decode error in a sheet from
      either page, with the reason when available.
- [ ] Use existing Base UI/shadcn controls, badges, loading/error/empty states,
      Georgian copy, TanStack Form/Zod validation, and the app's feedback conventions.

## 5. Live map and position history

- [x] Reuse MapLibre for named markers on the current device result page and show
      the latest valid fix, its timestamp, and last contact. Poll in the first
      milestone before adding subscriptions and richer selection.
- [x] Use a map beside searchable device cards (battery, fix age, history link).
      Selecting a card or pin centers
      the tracker and opens a popup with battery, speed, fix time, and a history
      link. Tracker pins are circular with a battery dot and a distinct stale style.
      The panel includes up to 200 matching devices, including disabled devices,
      and refreshes every 15 seconds.
- [x] Preserve the map viewport when search results change or return no matches.
      Make popup controls reachable from a focused pin and restore pin focus on close.
- [x] Add an optional GPS layer to the Jobs Map for users with `manage.access` and
      `gps.read`. It reuses the same pins and popup and shows each tracker's latest
      known location, labelled stale after 30 minutes. The layer shows up to 200
      enabled devices with a valid fix and displays a count if more match.
      The Jobs Map date filter still filters jobs only.
- [x] Hide the Jobs Map GPS markers when a refresh fails, including on access denial.
- [ ] Reuse the existing realtime infrastructure to notify authorized clients
      after database commits. Reconnects must refetch authoritative persisted state.
- [ ] Distinguish server connection, recent reports, valid fix, and stale location.
      A connected tracker can still have an old position or a decoder error.
- [x] Prevent invalid fixes from replacing a valid current marker. Clearly label
      an old marker rather than presenting it as a fresh location.
- [x] Add up to seven calendar days of history (Tbilisi time) and a route map.
      Break the route at invalid fixes or reporting gaps longer than five minutes.
- [x] Replace the paginated raw report table with period totals, route playback
      and a trips and stops timeline (2026-12-11). The server returns one thinned
      track (parked reports sampled every four minutes, all movement kept, at most
      8,000 points); trips start at 5 km/h and the stop threshold is a URL filter.
      The Last 3 Days and Last 7 Days shortcuts were removed.

## 6. Automatic geofencing on the jobs map

Required behavior: when a tracker enters the configured area of an installation,
measurement, or other task marked on the jobs map, automatically show that the
device is at that location. When it leaves, automatically update its presence
status and record that it left. Re-entry must update the status again.

Use the existing jobs feature and its `installation`, `measurement`, and `other`
types. Do not introduce separate competing task or measurement modules.

### Areas and device presence

- [x] Display a circular geofence at every mapped job location. The job
      coordinates give its center. The company diameter defaults to 200 m and GPS
      managers can enter and save a whole-meter diameter from 1 through 32767 in the
      map legend on `/manage/gps`. Saved revisions retain the author and timestamp,
      and open jobs maps redraw through the existing jobs live topic.
- [x] Jobs without map coordinates have no zone. The map tools can hide or show
      the geofence layer, which is visible initially.
- [x] Define eligible devices/targets and their relationship explicitly. Track
      presence per device and area, rather than one global status on the device.
      A job qualifies while it is `pending`, `en_route` or `on_site`, has map
      coordinates and an enabled assigned tracker; `gps_job_presence` holds one row
      per device and job.
- [x] Evaluate all relevant enabled areas. Overlapping areas can legitimately
      contain the same device, and several devices can be at the same task location.
      Every qualifying job of a device is evaluated for each fix; a visit that
      overlaps another open visit of the same device is marked uncertain.
- [x] Keep automatic location presence distinct from job execution/completion,
      employee attendance, and timesheet approval. The automatic status requested
      here means the device is at or outside the location; it does not establish
      that a person started or completed the work. Since migration
      `0093_gps_reference_counter.sql` GPS writes no attendance sessions.

### Automatic transitions

| Observation                                               | Required result                                                                                                     |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| No reliable fix or no configured area                     | Presence is unknown or unconfigured. Do not invent an arrival or departure.                                         |
| First reliable observation inside an area                 | Confirm presence at the location and record an initial observed entry; do not infer an earlier arrival time.        |
| First reliable observation outside an area                | Initialize outside status without falsely claiming that the device previously left it.                              |
| Confirmed outside-to-inside transition                    | Set presence to at location, record an entry event, and update the device/job map views automatically.              |
| Confirmed inside-to-outside transition                    | Set presence to outside, record an exit event with last departure time, and update the views automatically.         |
| Repeated reports in the same confirmed state              | Refresh evidence without duplicating entry/exit events.                                                             |
| Signal loss, invalid fix, disconnect, or decoding failure | Mark freshness as stale/unknown as appropriate; preserve the last confirmed presence and never manufacture an exit. |

- [ ] Store area configuration/version, current device-area presence, and immutable
      entry/exit events linked to the source position, device, and job/task. Include
      observed device time and receipt/processing times for traceability.
      Partly done: presence rows store the geofence version and diameter, and
      `gps_job_visit` rows keep the entry and exit fix IDs and times. A visit is
      completed in place at exit rather than stored as separate immutable events.
- [x] Calculate presence server-side using validated positions and meter-based
      distances. Reuse PostgreSQL/PostGIS capabilities where appropriate; do not
      compare latitude/longitude degrees as if they were meters. Haversine meters
      in `gps-geofence.rules.ts`.
- [x] Define boundary tolerance and confirmation/dwell rules to avoid status
      flicker caused by GPS drift. Make any confirmation delay explicit to the UI.
      Entry needs 3 minutes inside, exit 5 minutes outside with a small outer
      margin, and tracker sleep never manufactures an exit.
- [ ] Use suitable fresh, valid fixes. Reject implausible positions for presence
      decisions without discarding the original diagnostic evidence. Partly done:
      only valid fixes are used; implausible jumps are not yet rejected.
- [x] Apply transitions atomically and idempotently, including concurrent reports.
      Duplicate or older packets must not reverse current presence or duplicate events.
      Each device is processed under an advisory lock from a fix-time watermark, and
      visit and crew inserts are conflict-safe.
- [ ] Historical replay/backfill may create explicitly historical results but must
      not trigger current live transitions, notifications, or overwrite newer state.
- [ ] Handle area edits, task relocation, device disablement, and removed areas
      explicitly. Re-evaluation caused by configuration is not a physical crossing;
      preserve its distinct cause and the historical area version.
- [ ] Publish committed transitions through the existing realtime mechanism so
      both GPS details and the jobs map update without a manual refresh. Partly
      done: a confirmed entry or exit signals the `jobs` realtime topic; the GPS
      device pages are not signalled yet.
- [ ] Show explicit Georgian presence labels and arrival/departure times. Preserve
      existing job kind colors and execution status; do not communicate presence by
      color alone or overwrite existing job workflow badges.

### Office zone (task H of the overtime task list, 2026-12-15)

- [x] One company office: `company_office` (migration `0107_company_office.sql`)
      appends a revision with latitude, longitude, zone diameter (1 to 32767 m),
      author and time, like `job_geofence_setting`. No row means no office.
      Only administrators and owners (`manage.access` and `company.configure`) set or move it from
      the jobs map context menu (**ოფისის მონიშვნა** / **ოფისის აქ გადატანა**)
      or change the diameter from the office pin; every jobs map reader sees the
      teal pin and zone, and the geofence switch hides the zone with the job zones.
- [x] `processGpsOfficePresence` runs in the GPS presence task after the job
      zones and evaluates every enabled tracker with the job zone state machine:
      3 minutes inside to confirm an entry, 5 minutes outside to confirm an exit,
      sleep never manufactures an exit. `gps_office_presence` keeps one dwell
      state per tracker and `gps_office_crossing` stores each confirmed `exit` or
      `entry` once per fix, dated at the first fix of the transition.
- [x] Initial observations and office moves are not crossings: a tracker without
      office state, or whose state belongs to an older office revision, starts
      inside or outside from its next fix (`initialOfficePresence`).
- [x] GPS retention keeps crossing fixes and the office resume points.
- [x] A job tracker's office exit ends its crew members' open after-hours
      sessions (task E, `processGpsJobDepartures`, migration
      `0108_attendance_gps_departure.sql`); see `docs/attendance/attendance-review.md`,
      "GPS departure ends an after-hours session". GPS visits still never create
      or change sessions.

### Crew corrections (task I of the overtime task list, 2026-12-16)

A visit's crew is snapshotted from `job_employee` at confirmed entry. Decision 21 lets users with `manage.access` and `payroll.gps.review` (HR, administrators and owners) correct it on a recorded visit from the GPS item of the payroll review sheet (**შემსრულებლები**): remove a person, add one, or both at once to replace one with the other, with an optional reason of 5 to 500 characters; an empty one stores the default note **GPS ვიზიტის შემსრულებლები შესწორდა** (made optional on 2026-12-16 at the owner's request).

- **Storage.** A removed person keeps the `gps_job_visit_crew` row with outcome `removed`; every reader already counts only `recorded`, so payroll, the attendance pages and the live in-zone status drop them at once. An added person gets a `recorded` row with the visit's on-site seconds, because the times belong to the vehicle; re-adding someone flips their row back. Every save appends a `gps_job_visit_crew_change` row (actor, visit, removed and added employee, source, reason; migration 0109).
- **Payroll.** Each removal or re-addition raises the row's `revision`. Payroll adds it to the GPS item fingerprint once above 0, so fingerprints of untouched visits keep their value, a removed person's approval stops counting, and it is never reused after a re-addition: the item returns as `stale_override`. The once-per-person overlap rule applies to the added person like any of their visits.
- **Refusals.** The correction takes the payroll month lock first (`assertPayrollMonthOpenFor`) and refuses a month finalized in the old format or a person already paid at the salary stage for it. Nobody may change their own GPS pay. A person not counted on the visit cannot be removed, and one already counted cannot be added.
- **Attendance.** `reopenGpsDeparturesAfterCrewRemoval` marks the removed person's departure evidence closed because of this visit: the `job_arrival` close at this visit, or an `office_exit` close of the same job and tracker in the 12 hours before entry. It sets `crew_corrected_at`, returns an approved or rejected session to pending, and audits `attendance.gps_crew_corrected`. HR sees a warning on the session. The added person's session is never closed after the fact.
- **Open visits.** Saving a job's assigned employees calls `syncOpenVisitCrew`: open visits of the job remove people no longer assigned and add new ones (inactive accounts as `ineligible`, as at entry), logged with source `job_assignment` and the job editor as actor. Completed visits only change through an HR correction.

### Paid travel legs (2026-12-16)

Design, decisions and tasks: [GPS travel pay](gps-travel-pay-tasks.md). It replaces decision 7 of the overtime task list (travel unpaid).

- **Legs.** `processGpsTravelLegs` (`gps-travel.service.server.ts`) runs last in `gps:geofence-presence`, after job zones, office crossings and departures. For every enabled tracker it reads the office crossings and job visits of the last 3 days plus the 16 hour trip limit and builds legs with `buildTravelLegs` (`gps-travel.rules.ts`): office exit -> first job zone entry, job zone exit -> next job zone entry, job zone exit -> office entry, and a job zone exit with no next anchor within 16 hours, or followed by another office exit, as `not_returned`. Overlapping or touching visits are one stop. An office exit followed by an office entry, with no job, is not a leg. Visits to a job whose site lies inside the office zone are ignored, because being there is being at the office; otherwise such a job (found on 2026-12-16 in the real data: a job created about 60 m from the office) splits a return into a leg earned by the wrong crew.
- **Storage.** `gps_travel_leg` (migration 0110) keeps the origin and destination anchors, departure and arrival, the company-local work date, both points, the straight-line distance and the job whose office distance HR may set. `gps_travel_leg_crew_visit` names the visits whose recorded crew earns the leg: the destination stay, or the last stay on the way back. A leg is written once, when its destination is known; the unique origin index makes a retried run a no-op. Legs are facts only; payroll plans and prices them.
- **Routes.** After recording legs, the task fills `route_meters` and `route_seconds` (migration 0111) and `route_provider` (migration 0112) for up to 25 recent legs per run. It asks our own OSRM server first (`ROUTING_OSRM_URL`, see [OSRM road routing](../operations/osrm-routing.md)), then the Geoapify Routing API with the address search's `GEOAPIFY_API_KEY`; a leg between the same two places (within about 50 m) as an earlier routed leg reuses it, with its provider, without a request, and a failed request is retried after an hour. Photon has no routing. Without either provider, payroll plans legs from the straight line and the city and highway speeds. The travel card credits OpenStreetMap and the provider that answered. In production the key is already set: `GEOAPIFY_API_KEY` in the VPS file `/var/www/team-adwings/.env.docker` (where it also serves as the address search fallback), which `compose.vps.yaml` passes to the blue and green web containers that run the `gps:geofence-presence` task, so routing needs no extra setup. Routing and the address search fallback share that key's free plan. Never copy the key into the repository or documentation.
- **HR distance.** `job_travel_distance` (append-only, migration 0110) holds a reviewer's one-way road distance from the office for a job. It applies to every month after the last paid one: the latest month with a published payment or a statement finalized in the old format. `saveJobTravelDistance` requires `manage.access` and `payroll.gps.review`, rechecked from the stored account.
- **Crew corrections** change who earns a leg, because payroll reads the crew rows at calculation time and their `revision` joins the travel item's fingerprint.

### Geofence verification

Current coverage: rule tests for Haversine distance, drive-bys under 3 minutes,
entry and exit dwell, drift under 5 minutes, tracker sleep inside the zone, and
invalid or out-of-order fixes; PostgreSQL tests for idempotent crew visits,
ineligible crew members and GPS staying out of attendance. The items below stay
open until the remaining cases are covered.

- [ ] Test initial inside/outside observations, entry, exit, and re-entry.
- [ ] Test GPS drift, boundary tolerance, confirmation rules, and inaccurate fixes.
- [ ] Test gaps, disconnects, stale data, and the observed heartbeat decoder errors
      without falsely recording a departure.
- [ ] Test overlapping areas, multiple devices, duplicate/concurrent/out-of-order
      reports, historical replay, and reconnects.
- [ ] Test area edits/removal, disabled devices, missing map coordinates, and all
      supported job kinds, including measurements and other tasks.
- [ ] Test persistence and authorization, and verify the rendered live map updates
      with clear Georgian state labels.

## 7. Permissions, retention, and production delivery

- [x] Audit privileged device registry changes with the actor and before/after
      values in the same transaction as the update.
- [ ] Scope future message and realtime reads. Keep raw packet access more
      restricted than map access.
- [ ] Audit geofence configuration changes and record automatic transitions with
      their system cause and source evidence.
- [x] Decide separate retention for positions, decoded telemetry, connections,
      geofence events, and raw diagnostics before adding cleanup jobs.
      Positions, with their decoded telemetry columns, are kept six months by the
      daily `gps:retention` task; geofence visits and crew rows are permanent;
      diagnostics are one bounded row per device and kind; there is no connection
      table. See the retention notes in `gps-receiver.md`.
- [x] Document and verify the manual GPS image rollout on the VPS as a
      separate Compose project.
- [ ] Add the GPS image and required operational files to the existing deployment
      workflow, preserving independent worker releases and stable private configuration.
- [x] Connect the worker to PostgreSQL privately with appropriate credentials and
      bounded failure handling. Do not expose the database as a public GPS endpoint.
- [x] Test GPS migrations against disposable PostgreSQL and verify the tracker
      reconnects and sends positions after a VPS receiver recreation.
- [ ] Test database outage and backlog recovery, and verify rollback
      compatibility without deleting history or volumes.

## Delivery order and open decisions

1. Check the matching live heartbeat reply and confirm which optional telemetry
   fields the physical TK905-4G sends.
2. Add message and connection history, restricted packet inspection, and
   connection/freshness indicators with realtime updates.
3. Deliver geofence configuration, persisted entry/exit transitions, and automatic
   presence updates on the jobs map, including measurements and other tasks.
4. Finish retention, backlog recovery and journal import, automate image delivery,
   and verify the full flow and rollback with physical devices.

Keep these choices explicit when implementing: permission grants; retention
periods; reporting/staleness thresholds; area radius and boundary/confirmation
defaults; device-to-task eligibility; and whether transition notifications are
needed. Notifications and any mapping from presence to job execution transitions
require separately defined product rules. These choices do not remove the required
automatic at-location and left-area behavior described above.
