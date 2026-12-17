# Paid GPS travel time: design and task list

Design and decisions for paid travel time, requested on 2026-12-16. It replaces decision 7 of [the overtime refactor](../attendance/overtime-refactor-tasks.md) (travel unpaid apart from the 20-minute GPS allowance). The open questions were answered on 2026-12-16 and are recorded as decisions 1 to 11 below. Tasks: [GPS travel pay checklist](gps-travel-pay-checklist.md).

Behavior reference: [payroll](../payroll/payroll.md) (GPS counter), [GPS implementation plan](gps-implementation-plan.md), [attendance review](../attendance/attendance-review.md), operating guide at `/manage/guide`.

## Why

Crews often work at the office until 18:00 and then drive 4 to 5 hours to a job, between jobs and back. Today that road time earns nothing: task E ends the after-hours session when the job vehicle leaves the office, and only the time inside a job zone is paid (`gps_job_earning`). Crews may think their hours stopped counting the moment they got into the vehicle.

## Terms used below

- **Anchor**: a confirmed point in time already stored by the GPS presence task: an office exit or entry (`gps_office_crossing`), or a job zone entry or exit (`gps_job_visit.confirmed_entry_at` / `confirmed_exit_at`). Anchors always belong to one tracker.
- **Leg**: the drive between two consecutive anchors of the same tracker: office exit -> first job zone entry, job zone exit -> next job zone entry, last job zone exit -> office entry.
- **Trip**: a chain of legs that starts with an office exit and ends with an office entry (or with a vehicle that never returns). Office -> A -> B -> C -> office is one trip with four legs.
- **Planned distance**: straight-line distance between the leg's two points times the company road factor, or the HR distance override of the job for an office leg.
- **Planned time**: planned distance / company travel speed + the fixed buffer per leg.
- **Actual time**: the time between the leg's two anchors.
- **Paid time**: min(actual time, planned time) (decision 2).
- **Priced interval**: the paid time placed at the start of the leg, `[departure, departure + paid time]`. It decides which part falls inside the scheduled shift (decision 4) and which clock-in time it replaces.

## Design

### 1. Legs come from the vehicle's GPS, not from clock-in

A leg is built only from anchors of one tracker, in time order:

| Origin anchor | Destination anchor                      | Leg                                  |
| ------------- | --------------------------------------- | ------------------------------------ |
| Office exit   | First confirmed job zone entry after it | outbound                             |
| Job zone exit | Next confirmed job zone entry           | between jobs                         |
| Job zone exit | Office entry                            | return                               |
| Job zone exit | none within the trip limit              | return, vehicle not back (section 4) |

- The visit used as a destination is any confirmed `gps_job_visit` of the tracker; the visit already names its job and its coordinates.
- Overlapping or touching visits (one stay in several zones) are one stop: the leg ends at the earliest entry of the stay and the next leg starts at the latest exit of the stay. This matches "the allowance is paid once per stay" in `docs/payroll/payroll.md`.
- A leg whose origin is an office exit and whose next anchor is an office entry (the vehicle went somewhere that is not a job and came back) is not a leg: nothing is paid.
- Trip limit (proposed default): if no next anchor follows a job zone exit within 16 hours, or the next anchor is an office exit, the trip ends there without an office entry.
- The leg engine is about two points, two instants and a crew, not about jobs, so the later business-trip feature (მივლინება: daily fixed pay, 8 normal hours, destination city, distance-based travel) can reuse it. That feature is not built here.

### 2. Pay the planned time, capped by what happened

- Planned distance: haversine distance between the two points times `travelRoadFactor` (default 1.3). For an office leg (outbound or return), HR's per-job distance override replaces the computed distance, because mountain roads differ. A leg between two jobs always uses the computed distance.
- Planned time = planned distance / `travelSpeedKmh` (default 100) + `travelBufferMinutes` (default 15) (decision 1).
- Paid time = min(actual, planned) (decision 2). A detour, such as resting at home for 2 hours, only makes the actual time longer, so it is never paid.
- A leg whose actual time is longer than planned time by more than `travelReviewThresholdMinutes` (default 60) gets the flag `gps_travel_over_planned` for HR review. It still pays the planned time.
- A job without coordinates and without an HR override cannot be planned. Proposed default: the leg is stored with `gps_travel_no_distance`, pays 0 and asks HR to enter the job's distance; saving the override reprices it.

### 3. Who earns a leg

- The recorded crew (`gps_job_visit_crew.outcome = 'recorded'`) of the leg's destination visit. For a return leg (and a vehicle that never returns), the recorded crew of the last visit.
- Crew corrections (`gps-visit-crew.service.server.ts`) change who earns the leg the same way they change visit pay: payroll reads the crew at calculation time, and the crew row's `revision` joins the travel item's source hash, so an approval for a removed person stops counting and is not reused after a re-addition.
- Only active accounts and active employment earn, as with visits (`ineligible` crew rows are ignored).

### 4. Vehicle that never re-enters the office zone

It drops the crew at home or parks elsewhere. Decision 3: pay the planned return time from the last job to the office, flagged `gps_travel_not_returned` so HR sees that it was not driven as recorded. The priced interval starts at the last job zone exit.

### 5. Each second is paid once

- Travel uses the GPS mechanism "Approval replaces, it never double-counts": an approved or adjusted travel item subtracts its priced interval from overlapping clock-in sessions before hourly pricing, and from the person's GPS zone time if they ever overlap (they should not, since a leg ends at a zone entry).
- Forgotten 18:00 clock-out: the session runs to the 18:15 automatic cutoff, the vehicle leaves at 18:05, and from 18:05 the approved travel item replaces the clock-in time. Nothing is paid twice.
- Task E already ends an after-hours session at the office exit, which is exactly where the outbound leg begins, so the two meet without overlap.
- Travel inside scheduled hours (decision 4): the part of the priced interval inside the employee's scheduled shift is dropped, because the shift already pays it. A daytime trip fully inside the schedule creates no item.
- GPS allowance (decision 5): unchanged. Every stay keeps its allowance under the existing rules, also when it was reached by a paid leg.

### 6. Storage and payroll (as built)

- `gps_travel_leg` (`src/db/schema/gps/gps-travel.schema.ts`, migration `0110_gps_travel_leg.sql`, UUIDv7 key, a comment on every column) stores only recorded facts: tracker, origin kind and anchor (office crossing or visit), destination kind and anchor (visit, office crossing, or none for `not_returned`), departure and arrival, company-local work date and timezone, both points, the straight-line distance and the job whose office distance HR may set. Partial unique indexes on the origin anchors make the GPS task idempotent; a leg is written once, when its destination is known, and never changed. Planned and paid time are not stored: payroll plans every leg with the month's rules and HR's distance in force, so a rule change reprices without rewriting legs.
- `gps_travel_leg_crew_visit` names the visits whose recorded crew earns the leg (a stay over overlapping zones can name several); payroll reads their crew rows at calculation time, so crew corrections apply at once.
- Road routes (decision 7): `route_meters`, `route_seconds` and `route_checked_at` on the leg (migration `0111_gps_travel_route.sql`). After recording legs the GPS task asks Geoapify (`routing-geoapify.server.ts`) for up to 25 recent legs per run, reuses the route of an earlier leg between the same two places, and retries a failed request after an hour. Without `GEOAPIFY_API_KEY` (local development) no request is made.
- Per-job distance: append-only `job_travel_distance` revisions (job, meters or null, start month, actor, reason with a default note, time). A GPS reviewer (`manage.access` and `payroll.gps.review`, rechecked from the stored account) saves it from **მანძილი** on the travel card. It applies to every month after the last paid one (decision 10).
- Company settings: `gpsTravel` in the dated rate rules (`enabled`, `citySpeedKmh`, `highwaySpeedKmh`, `bufferMinutes`, `roadFactorPercent`, `reviewThresholdMinutes`), edited in the GPS tab of `/manage/payroll/rates` with Zod bounds and Georgian labels. Defaults: on, 65 and 100 km/h, no buffer, 130%, 60 minutes; older versions read these defaults (decision 9).
- Payroll (`gps-travel-items.rules.ts`, called from `evaluateAttendancePayrollMonth` before hourly pricing): hourly salaries get `gps_travel` items (reviewed like GPS zone time, approved intervals carved out of clock-in sessions); fixed salaries get `fixed_gps_travel` suggestions at the hourly equivalent, which count in no total and are paid with **ბონუსად დამატება**. The source hash covers the leg, distance facts and HR distance, plan, crew rows and revisions, rate, priced intervals and overlapping clock-in sessions.

### 7. Where it is shown (as built)

- HR review sheet: the travel card (`review-item-travel-details.tsx`) shows the route with departure and arrival (only the departure for a vehicle that never returned), the planned distance with its source badge, planned, actual and paid time, the part left to the shift, the clock-in time it replaces, and **მანძილი** for an office leg. The day breakdown shows approved travel as its own **GPS გზა** row at 1.0x.
- Employee `/payroll`: the salary tile shows **მათ შორის GPS გზა** (approved hourly travel, or fixed-salary travel hours); a fixed salary also counts its travel in **განრიგზე მეტი**. No visit details or waiting items.
- Rates page: GPS tab section **გზაში გატარებული დრო** with the switch, the four fields and a 50 km example; the read-only table lists travel.
- `/manage/guide`: payroll topic **GPS გზა** and GPS topic **GPS გზა: მონაკვეთები**, each with an example.

## Decisions recorded on 2026-12-16

1. Planned time defaults: 100 km/h plus 15 minutes per leg. HR changes both in the GPS rules of `/manage/payroll/rates`.
2. A leg pays min(actual GPS time, planned time). A faster drive pays the real time; a detour never pays more than the plan.
3. A vehicle that never re-enters the office zone pays the planned return time from the last job to the office, flagged `gps_travel_not_returned` for HR.
4. Travel inside the employee's scheduled shift is paid only by the shift and creates no travel item. Only the part of a leg outside the schedule is paid as travel. Example, an hourly crew member scheduled 10:00-19:00: the vehicle leaves the office at 15:00 and reaches the job at 16:20 (planned 70 minutes): the whole drive is inside the shift, the clock-in pays it, no travel item. The crew leaves the job at 18:30 for a second job and arrives at 19:40 (planned 60 minutes, priced 18:30-19:30): 18:30-19:00 stays with the shift, 19:00-19:30 is a 30 minute travel item. The return leg 21:00-22:10 (planned 70 minutes) is fully outside the shift: a 70 minute travel item. The rule follows the schedule, not the clock-in, so travel never pays for scheduled time the employee did not clock (that stays an attendance question for HR).
5. The 20-minute GPS allowance stays on every stay under its existing rules, also for stays reached by a paid travel leg.
6. Travel pays a flat base hourly rate: no evening, night or rest-day premium, at any hour. Fixed salaries see the hours only (decisions 17 to 19 of the overtime refactor).

## Decisions recorded on 2026-12-16 (second round)

7. Replaces decision 1. Distance and drive time come from Geoapify routing (the provider the address search already uses). Photon, the self-hosted geocoder, only turns addresses into coordinates and cannot route; a self-hosted router such as OSRM could become the first choice later. Without a route the fallback is the straight line times 130% (roads are longer than the straight line; 130% is a common rule of thumb and a rate setting) at 65 km/h for the part of the leg inside Tbilisi and 100 km/h outside it. The 15 minute buffer is dropped (default 0, the setting stays).
8. Replaces decision 4 for hourly salaries. Travel is paid even before the 8-hour shift is finished: the drive and the time in the job zone count from the office exit. The attendance session is not clocked out automatically at the office exit for now (a later refactor may add it); an approved leg replaces the overlapping clock-in time, so nothing is paid twice. Fixed salaries keep decision 4, because the salary already pays the shift. The 20-minute GPS allowance stays as before.
9. Travel pay is on from now: the default rules have it on, and HR can turn it off from a month.
10. HR's distance correction applies to every month that is not paid yet: every month after the latest month with a published payment or a statement finalized in the old format. Paid months keep the distance they were paid with.

## Decision recorded on 2026-12-16 (after the real-data check)

11. Route drive times are used as Geoapify returns them, with no traffic factor and no minimum time per leg, and the road factor stays at 130%. The real-data check showed that free-flow route times are often shorter than real city drives, so short city legs pay little; the owner chose not to raise them.

## Decision recorded on 2026-12-17 (after the OSRM real-data check)

12. Decision 11 applies to OSRM too: OSRM drive times are used as OSRM returns them, with no city traffic factor and no minimum time per leg. In the replay of 13 real legs (30 November to 15 December), daytime Tbilisi drives took 1.5 to 3 times OSRM's free-flow time; OSRM planned 177 paid minutes in total, against about 248 with a 150% city traffic factor and 191 with a 10 minute minimum. To be revisited after a month of real OSRM routes; legs more than 60 minutes over plan are already flagged for HR.

## Tasks

The task list, with everything done on 2026-12-16 and the next tasks (self-hosted OSRM routing, payroll month close), is in [GPS travel pay checklist](gps-travel-pay-checklist.md).
