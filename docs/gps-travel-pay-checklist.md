# GPS travel pay: task checklist

Working checklist for paid GPS travel and its follow-ups. Design and decisions 1 to 10 are in [GPS travel pay](gps-travel-pay-tasks.md). Mark an item `[x]` only after it is implemented and verified, and note how.

Status on 2026-12-16: sections 1 to 7 are done and merged into `refactor/payrolls` (commits `b9c430a` and `b1462b5`); sections 8 (OSRM) and 9 (month close) are not started. `[x]` = done and verified, `[ ]` = not done. Migrations 0110 and 0111 are applied to the local development database.

## Done on 2026-12-16

### 1. Design and decisions

- [x] Design written and decisions 1 to 6 recorded with the owner, then decisions 7 to 10 in a second round: Geoapify road routes first, 65 km/h inside Tbilisi and 100 km/h outside as the fallback, no buffer, hourly travel paid inside the shift, travel on by default, HR distance for every unpaid month.
- [x] Decision 7 of the overtime refactor (travel unpaid) and the related task E and Q2 lines in `docs/overtime-refactor-tasks.md` marked superseded.

### 2. Travel legs from GPS

- [x] `buildTravelLegs` (`src/features/gps/gps-travel.rules.ts`): legs between office exits and entries and job zone visits of one tracker. Office -> A -> B -> office is three legs; overlapping zones are one stop; a 16 hour trip limit; a vehicle that never returns gets a `not_returned` leg; an office round trip without a job is not a leg.
- [x] `planTravelLeg`: HR distance at the route's average speed, else the road route's drive time, else the straight line times 130% at the city speed for the part inside Tbilisi (`TBILISI_BOUNDS`, `tbilisiShare`) and the highway speed for the rest. Paid time = min(actual, planned). Flags: over planned, not returned, no distance. No job types, so the later business-trip feature can reuse it.
- [x] Schema: `gps_travel_leg`, `gps_travel_leg_crew_visit`, `job_travel_distance` (migration 0110) and the route columns `route_meters`, `route_seconds`, `route_checked_at` (migration 0111), with a comment on every column. Decision kinds widened to `gps_travel` and `fixed_gps_travel`.
- [x] `processGpsTravelLegs` runs last in the `gps:geofence-presence` task: records each leg once with the visits whose crew earns it, then fills road routes for up to 25 recent legs per run.
- [x] Geoapify routing adapter (`src/server/integrations/routing-geoapify.server.ts`) using the address search's `GEOAPIFY_API_KEY`; a repeated drive between the same two places reuses its route; a failed request is retried after an hour. Without a key, payroll uses the straight line and the speeds. Production already has the key in the VPS file `/var/www/team-adwings/.env.docker`, passed to the web containers by `compose.vps.yaml`, so routes start working on deploy; the local `.env` has none, so local runs use the fallback.

### 3. Payroll

- [x] `gps_travel` items for hourly salaries (`gps-travel-items.rules.ts`): flat base rate, no evening, night or rest-day premium; waits for a GPS reviewer; once approved it replaces the overlapping clock-in time, so nothing is paid twice; counts inside the scheduled shift too (decision 8). The 20-minute GPS allowance is unchanged.
- [x] `fixed_gps_travel` suggestions for fixed salaries at the hourly equivalent, only outside the shift, paid by HR with **ბონუსად დამატება**; the employee sees hours only.
- [x] Crew corrections move a leg to the corrected crew and reopen an earlier approval through the crew row revision in the source hash.
- [x] Travel settings in the dated rate rules (`gpsTravel`): on by default, 65 and 100 km/h, buffer 0, road factor 130%, review threshold 60 minutes.
- [x] HR's distance from the office for a job (**მანძილი** on the travel card), audited, applied to every month after the last month with a published payment or an old-format finalized statement. Today no month is marked paid, so it applies to every month until the month close task below exists.

### 4. Screens

- [x] HR review sheet: travel card with the route, distance and its source, planned, actual and paid time, the clock-in time it replaces, and the **მანძილი** sheet.
- [x] Day breakdown: approved travel as its own **GPS გზა** row.
- [x] Employee `/payroll`: **მათ შორის GPS გზა** on the salary tile; fixed-salary travel counted in **განრიგზე მეტი**.
- [x] Rates page, GPS tab: **გზაში გატარებული დრო** with the switch, both speeds, buffer, road factor, review threshold and a worked example; the read-only rules table lists travel.
- [x] Browser checks at this worktree's dev server (127.0.0.1:3007, because :3005 serves the main checkout) with temporary test rows removed afterwards: travel cards, distance save and repricing, approval, rates section, employee salary tile. Fixed while checking: a not-returned leg showed "მიმდინარე", and the switch row overflowed its card. Not seen live: an hourly employee's own page, which needs that employee's sign-in; a view test covers it.

### 5. Guide and documentation

- [x] `/manage/guide`: payroll section **GPS გზა** and GPS section **GPS გზა: მონაკვეთები**, each with an example.
- [x] `docs/payroll.md` (rate settings, GPS travel section) and `docs/gps-implementation-plan.md` (paid travel legs, routes, HR distance).

### 6. Real-data check on `refactor/payrolls`

- [x] Replayed the tracker's real fixes of 30 November to 13 December on a temporary copy of the dev database (dropped afterwards), with the office saved on the jobs map and real Geoapify routes. 17 office crossings and 11 legs; the legs, crews and routes match the trips (for example office -> გალერი 01:00-01:51, route 13 km and 13 minutes, paid 13 minutes; the return 15:28-15:58 paid 15 minutes to the გალერი crew).
- [x] Found and fixed: a job inside the office zone (ლოკაცია1, about 60 m from the office) split the 13 December return into a leg earned by the wrong crew and duplicated the 01:00 departure. Job visits inside the office zone are now ignored as stops; regression test in `gps-travel.rules.test.ts`.
- [x] Owner decision (decision 11, 2026-12-16): no traffic factor and no minimum time. Geoapify drive times stay as they are and the road factor stays at 130%, although free-flow route times are often shorter than real city drives (2 km planned 2 minutes, driven in 9 to 10; 13.6 km planned 15, driven in 30).

### 7. Verification

- [x] Tests: `gps-travel.rules.test.ts`, `gps-travel-items.rules.test.ts`, `routing-geoapify.server.test.ts`, `gps-travel.schemas.test.ts`, rate rule and schema tests, `review-item-travel-details.test.tsx`, `attendance-payroll-day-breakdown.test.ts`, the travel case in `live-payroll.rules.test.ts`, and the travel case in `gps-geofence-presence.integration.test.ts` (legs once, crews, approval, HR distance and unpaid months, crew correction, vehicle not returning, routes filled and reused).
- [x] Last run on 2026-12-16: `pnpm lint` and `pnpm exec tsc --noEmit` clean; `pnpm test` 1470 passed; GPS and payroll DB suites with `RUN_MONTHLY_DB_TESTS=1` 379 passed; `pnpm db:check` clean; `pnpm build` succeeded.
- [x] After the office-zone fix: `pnpm lint` and `pnpm exec tsc --noEmit` clean; GPS suites with `RUN_MONTHLY_DB_TESTS=1` 111 passed; the commit hook's related tests passed.

## Next

### 8. Self-hosted OSRM routing (VPS and local)

Goal: road distance and drive time from our own server, with no outside service, no API key and no daily limit. Order after this task: OSRM, then Geoapify, then the straight line and speeds. The app already uses OpenStreetMap data (Photon, the jobs map), and OSRM uses the same data; keep the "© OpenStreetMap contributors" credit visible where routes or maps are shown.

Estimated size (to confirm on the VPS): the Georgia extract is about 100 MB; preparing it takes a few minutes and roughly 1 to 2 GB of memory; serving needs a few hundred MB of memory and about 1 GB of disk.

- [ ] Check the VPS memory and disk next to the app, PostgreSQL, the GPS receiver and Photon (read-only checks from `docs/vps-production-reference.md`). If preparation does not fit, prepare the data on another machine and copy it.
- [ ] `compose.osrm.yaml`: an independent Compose project like `compose.photon.yaml`, pinned `osrm/osrm-backend` image, unprivileged user, dropped capabilities, `mem_limit`, internal network only (no public port), health check.
- [ ] `docker/osrm/osrm-import.sh`: download the Geofabrik Georgia extract with its checksum, then `osrm-extract` (car profile), `osrm-partition` and `osrm-customize` (MLD), and swap the new data in without downtime. Monthly refresh, like Photon's.
- [ ] Local setup to test: a local compose file or profile and short steps in a new `docs/osrm-routing.md`.
- [ ] `routing-osrm.server.ts`: `GET /route/v1/driving/{lon},{lat};{lon},{lat}?overview=false`, read `routes[0].distance` and `routes[0].duration`, bounded timeout and response size, Zod-validated answer, safe errors. Config `ROUTING_OSRM_URL` (validated, empty = off).
- [ ] Use OSRM first in `fillTravelRoutes` (`gps-travel.service.server.ts`), then Geoapify, then nothing (payroll falls back to the speeds). Store which provider answered so HR sees it on the travel card.
- [ ] Decide with the owner: OSRM gives free-flow drive times, which can be too short in Tbilisi traffic. Option: a city traffic factor or minimum city speed applied to the Tbilisi share of a route.
- [ ] Tests: adapter unit tests, provider order (OSRM down -> Geoapify -> fallback), the GPS presence DB test with a stubbed OSRM.
- [ ] Docs: `docs/osrm-routing.md`, `docs/vps-deployment.md` (release steps), `docs/gps-implementation-plan.md`, `docs/payroll.md`, and the guide's **GPS გზა** sections.
- [ ] Verify locally and on the VPS: a known office-to-job route matches the map within reason; CI trio and build pass.

### 9. Payroll month close (თვის დახურვა)

Goal: HR or the accountant closes a month after paying it, so later changes cannot quietly change a paid month. Payout recording was retired on 2026-12-09, so today no month is marked as paid, and the **საბოლოო** badge on live salaries is automatic and locks nothing.

- [ ] Write `docs/payroll-month-close-tasks.md` and ask the owner: who may close and reopen (HR, accountant, administrator, owner), whether reopening needs a reason, whether a month can close while items wait for review, and whether employees see a closed or paid badge.
- [ ] Schema: an append-only close and reopen history (month, action, actor, time, reason) with a comment on every column.
- [ ] Server: close and reopen server functions with permission checks rechecked from the stored account; a closed month refuses attendance payroll decisions, bonus, premium and fine lines, GPS crew corrections and salary agreement backdating, reusing `assertPayrollMonthOpenFor` and the existing payment checks. Decide whether attendance corrections in a closed month are refused or only warned.
- [ ] GPS travel: change `saveJobTravelDistance` (`gps-travel-distance.service.server.ts`) to apply HR's distance to every month after the last closed month instead of the last paid one.
- [ ] Screens: **თვის დახურვა** and reopen actions on `/manage/payroll/monthly`, a closed badge on the month picker and rows, and the history with reasons.
- [ ] Guide section in `/manage/guide` with an example; `docs/payroll.md`.
- [ ] Tests: unit tests, a `RUN_MONTHLY_DB_TESTS=1` integration test (close, refused changes, reopen with audit, the travel distance rule), browser check, CI trio and build.
