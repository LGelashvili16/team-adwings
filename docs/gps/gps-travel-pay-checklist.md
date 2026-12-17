# GPS travel pay: task checklist

Working checklist for paid GPS travel and its follow-ups. Design and decisions 1 to 10 are in [GPS travel pay](gps-travel-pay-tasks.md). Mark an item `[x]` only after it is implemented and verified, and note how.

Status on 2026-12-17: sections 1 to 7 are done and merged into `refactor/payrolls` (commits `b9c430a` and `b1462b5`); section 8 (OSRM) is live in production since the release of 2026-12-17, with only the live check of the route credit left; section 9 (month close) is not started. `[x]` = done and verified, `[ ]` = not done. The local development database has every migration up to 0112.

## Done on 2026-12-16

### 1. Design and decisions

- [x] Design written and decisions 1 to 6 recorded with the owner, then decisions 7 to 10 in a second round: Geoapify road routes first, 65 km/h inside Tbilisi and 100 km/h outside as the fallback, no buffer, hourly travel paid inside the shift, travel on by default, HR distance for every unpaid month.
- [x] Decision 7 of the overtime refactor (travel unpaid) and the related task E and Q2 lines in `docs/attendance/overtime-refactor-tasks.md` marked superseded.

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
- [x] `docs/payroll/payroll.md` (rate settings, GPS travel section) and `docs/gps/gps-implementation-plan.md` (paid travel legs, routes, HR distance).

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

Goal: road distance and drive time from our own server, with no outside service, no API key and no daily limit. Order: OSRM, then Geoapify, then the straight line and speeds. The app already uses OpenStreetMap data (Photon, the jobs map), and OSRM uses the same data; the travel card credits "© OpenStreetMap" and the provider that answered. Guides: [OSRM road routing](../operations/osrm-routing.md) (VPS) and [run OSRM locally](../operations/osrm-routing-local.md).

Measured on 2026-12-16 with the real Georgia data and image `ghcr.io/project-osrm/osrm-backend:v26.11.0-debian`: the extract is 115 MB, the prepared data 310 MB, preparation about 2 minutes with a 1.16 GB memory peak at 2 threads (killed under a 1 GB cap, so the guide caps it at 1.5 GB), serving about 190 MB, answers in 2 to 25 ms.

- [x] `compose.osrm.yaml`: independent Compose project like `compose.photon.yaml`, pinned image, user `10001`, read-only root filesystem, all capabilities dropped, `no-new-privileges`, `mem_limit` 512 MB, 1 CPU, internal network only (no public port), health check through bash because the image has no curl. Routes only: steps, geometry and street names are switched off and the other request sizes kept at OSRM's minimum of 3 (below 3 it exits without a message). Verified locally on 2026-12-16: `config --quiet`, container `healthy` on `team-adwings_backend`, a route answered from another container on that network.
- [x] `docker/osrm/osrm-import.sh`: downloads the Georgia extract (Geofabrik with its MD5 by default; `OSRM_PBF_URL` and `OSRM_PBF_CHECKSUM=none` for the OpenStreetMap France mirror, because Geofabrik times out from some networks, including the development PC), refuses a file under 20 MB, then `osrm-extract` (car), `osrm-partition` and `osrm-customize` (MLD) with `OSRM_THREADS` (default 2) into `/data/next`, with a `SOURCE` note. The switch to `/data/current` stops the server for a few seconds; legs asked in that moment use Geoapify when its key is set (production has it), otherwise the speeds. Monthly refresh, like Photon's. Verified locally twice with the mirror.
- [x] Local setup: [run OSRM locally](../operations/osrm-routing-local.md), same image and options with `127.0.0.1:15000` (Windows keeps port 5000 for itself).
- [x] `routing-osrm.server.ts`: `GET /route/v1/driving/{lon},{lat};{lon},{lat}?overview=false&steps=false&alternatives=false&skip_waypoints=true`, reads `routes[0].distance` and `routes[0].duration`, shared bounded request (8 s timeout, 256 KB), Zod-validated answer, "no route" and errors reduced to `RoutingUnavailableError`. `ROUTING_OSRM_URL` must be a plain http(s) origin; empty = off; an invalid value turns OSRM off and is named once in the log without its value. Passed to the web containers by `compose.vps.yaml`.
- [x] Provider order in `routing.server.ts`, used by `fillTravelRoutes`: reuse an earlier leg's route, then OSRM, then Geoapify, then nothing (payroll falls back to the speeds). Migration 0112 adds `gps_travel_leg.route_provider` (`osrm` or `geoapify`, null exactly when no route is known), marks routes saved before it as Geoapify, and extends the leg check constraint. The HR travel card shows "გზის მარშრუტი: © OpenStreetMap · OSRM" (or Geoapify) whenever a route was used.
- [x] Tests: `routing-osrm.server.test.ts` (request shape, errors, "no route", setting validation), `routing.server.test.ts` (order, OSRM down -> Geoapify -> nothing), `review-item-travel-details.test.tsx` (credit only with a route), and the travel case in `gps-geofence-presence.integration.test.ts` with a stubbed OSRM that fails once (3 OSRM requests, 1 Geoapify fallback, providers stored). Real local OSRM through the app's adapter: office area -> გალერი 12.1 km and 15 min (Geoapify had 13 km and 13 min), the return 11.6 km and 15 min, Tbilisi -> Batumi 348 km and 4 h 42 min.
- [x] Docs: [OSRM road routing](../operations/osrm-routing.md), [run OSRM locally](../operations/osrm-routing-local.md), `docs/operations/vps-production-reference.md`, `docs/gps/gps-implementation-plan.md`, `docs/payroll/payroll.md`, `.env.example`, and the guide's **GPS გზა** section.
- [x] Owner decision (decision 12, 2026-12-17): decision 11 applies to OSRM too, with no city traffic factor and no minimum time. Replay totals: 177 paid minutes with OSRM as is, about 248 with a 150% city factor, 191 with a 10 minute minimum. Revisit after a month of real OSRM routes.
- [x] Local end to end (2026-12-16): with `ROUTING_OSRM_URL` in `.env` and `pnpm dev`, the GPS task routed a real leg through OSRM (11.7 km, 15 minutes, `route_provider` `osrm`). Replay of the real fixes of 30 November to 15 December on a temporary copy of the dev database (dropped afterwards): 18 office crossings and 13 legs, every route from OSRM. Planned with OSRM 177 paid minutes in total, with the straight-line fallback 131; office -> გალერი 12.2 km and 16 minutes (Geoapify had 13 km and 13 minutes), driven in 51.
- [x] VPS guide steps 1 to 6 (2026-12-17, reported by the owner): read-only checks passed (2.0 GB memory available, 22 GB disk free, `team-adwings_backend`, registry reachable, Geofabrik reachable through a redirect, mirror reachable), files in `/var/www/team-adwings/`, data prepared, OSRM healthy and answering the web container, `ROUTING_OSRM_URL=http://osrm:5000` in `.env.docker`.
- [x] VPS guide step 7 (2026-12-17, reported by the owner): released to `main` through PR #33 (commits `3aa59cf` and `57ed8ca`, which adds the Docker Hub login to the build because Docker Hub refused GitHub's shared runner address). The active web slot has `ROUTING_OSRM_URL=http://osrm:5000`, and production's first travel leg has `route_provider` `osrm`.
- [ ] Production check of the credit: open that leg's travel card in the HR review sheet and confirm it shows "გზის მარშრუტი: © OpenStreetMap · OSRM". Covered by `review-item-travel-details.test.tsx`, not seen live yet.

### 9. Payroll month close (თვის დახურვა)

Goal: HR or the accountant closes a month after paying it, so later changes cannot quietly change a paid month. Payout recording was retired on 2026-12-09, so today no month is marked as paid, and the **საბოლოო** badge on live salaries is automatic and locks nothing.

- [ ] Write `docs/payroll/payroll-month-close-tasks.md` and ask the owner: who may close and reopen (HR, accountant, administrator, owner), whether reopening needs a reason, whether a month can close while items wait for review, and whether employees see a closed or paid badge.
- [ ] Schema: an append-only close and reopen history (month, action, actor, time, reason) with a comment on every column.
- [ ] Server: close and reopen server functions with permission checks rechecked from the stored account; a closed month refuses attendance payroll decisions, bonus, premium and fine lines, GPS crew corrections and salary agreement backdating, reusing `assertPayrollMonthOpenFor` and the existing payment checks. Decide whether attendance corrections in a closed month are refused or only warned.
- [ ] GPS travel: change `saveJobTravelDistance` (`gps-travel-distance.service.server.ts`) to apply HR's distance to every month after the last closed month instead of the last paid one.
- [ ] Screens: **თვის დახურვა** and reopen actions on `/manage/payroll/monthly`, a closed badge on the month picker and rows, and the history with reasons.
- [ ] Guide section in `/manage/guide` with an example; `docs/payroll/payroll.md`.
- [ ] Tests: unit tests, a `RUN_MONTHLY_DB_TESTS=1` integration test (close, refused changes, reopen with audit, the travel distance rule), browser check, CI trio and build.
