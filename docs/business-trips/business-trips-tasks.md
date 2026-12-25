# Business trips (მივლინება): design and task list

HR and administrators record business trips: who goes, to which place or places in order, from which day until which day, and how much daily money each person receives. Payroll then pays every trip day as a normal 8 hour working day, the daily money, and every drive: from the office to the first stop, between stops, and back from the last stop. Mark an item `[x]` only after it is implemented and verified, and note how.

Status on 2026-12-18: decisions 1 to 22 agreed with the owner. Implemented on `refactor/payrolls`: schema and migrations 0113 and 0114, permission, rate rules, server, payroll, screens, clock card banner, attendance trip-day badges, the route total, the clock-in reminder skipping trip days, the pay preview per person on the trip form, guide and docs. Open: the OSRM restart on the VPS.

## What HR sees

- A **მივლინება** link in the management navigation opens `/manage/business-trips`, a list of trips (title, stops, dates, people, status) with search, a status filter and server-side pagination.
- **ახალი მივლინება** opens the create page `/manage/business-trips/new`: title, start and end date, one or more stops in order (each picked on the map with address search, with the date the crew arrives there), daily money (prefilled from the rates page, 30 GEL by default) and the employees. Each person gets the trip's dates and HR can shorten them.
- On save the server asks our OSRM server for the road distance and drive time of every drive the trip needs (office -> first stop, between stops, last stop -> office, and office <-> the stop where a late joiner starts or an early leaver ends) and stores each one, so a drive is never routed again unless a stop changes or HR asks for it.
- `/manage/business-trips/$tripId` is the edit page: the same fields, the route card (each drive with its distance, drive time, the provider that answered and when it was checked, and the total), each person's pay preview and the change history.

## Decisions

All agreed with the owner on 2026-12-17 (decision 2 changed the same day from the base rate to +30%; decision 19 added multi-stop trips and changed decisions 5, 9, 13, 14 and 18 to match).

1. **Trip day pay.** Every calendar day a person is on a trip, weekends and company rest days included, counts as an 8 hour working day.
   - Hourly salary: 8 hours at the person's base hourly rate per working trip day. It replaces that day's clock-in time, so nothing is paid twice, and no evening or night premium applies.
   - Fixed salary: a scheduled working day on a trip is already paid by the monthly salary, so nothing is added and no missing-day flag appears.
2. **Rest days inside a trip pay +30%.** A rest day is any day the person's schedule marks as a day off: their weekends and the company non-working days marked on `/manage/schedule`. Only the day pay goes up; daily money and travel stay the same.
   - Hourly: 8 hours × base rate × 130%.
   - Fixed: one extra day's pay × 130%. The day's pay is the monthly salary divided by the month's scheduled working days, the same daily divisor as the fixed rest-day bonus. Added automatically.
   - The 130% is a dated setting on `/manage/payroll/rates` (`businessTrip.restDayPercent`, default 130, 100 to 300), so HR can change it from a chosen month like the other rates.
3. **Daily money** (ანაზღაურება) is paid per person for every trip day, rest days included.
4. **Default daily money** is a dated company setting on `/manage/payroll/rates` (30 GEL by default). A new trip copies it, and HR can change the amount for that trip.
5. **Travel pay.** The sum of the person's drives (decision 19), each at the person's base hourly rate. A fixed salary uses its hourly equivalent (salary divided by the month's scheduled hours). Travel is paid on top of the 8 hour day, flat, with no evening, night or rest-day premium, like GPS travel. The drive from the office belongs to the person's first trip day, a drive between stops to the arrival date of the next stop, and the drive back to the office to the person's last trip day, so a trip that crosses into a new month pays each drive in its own month.
6. **Distance and drive time** come from OSRM, then Geoapify, then the straight line times the road factor at the city and highway speeds of the GPS travel rules (the same order and fallback as GPS travel). Each drive is asked separately with two points, which also stays inside our OSRM server's limit of 3 points per route, and is stored once with the provider and time.
7. **No approval step.** Saving a trip is the HR decision, so its pay counts in live salaries at once, for fixed salaries too. Editing a trip reprices it.
8. **GPS on trip days.** GPS zone time (`gps_job_earning`) and GPS travel (`gps_travel`, `fixed_gps_travel`) items of a trip member are not created for that person's trip days. The GPS facts stay recorded; only pay is skipped, so nothing is paid twice.
9. **Dates per person.** Each person defaults to the trip's dates; HR can shorten them inside the trip for someone who joins late or returns early. Their drives follow from the stop dates (decision 19), so HR enters nothing else.
10. **Who manages trips.** A new permission `business_trips.manage` for HR (`hr_manager`), administrators and owners. The accountant sees trip money in payroll through `payroll.read.all` but does not edit trips. Nobody records or changes a trip they are on (since 2026-12-25), because its days, daily money and drives are paid: the server refuses creating, editing, cancelling, rerouting and correcting a drive, the picker leaves out the signed-in person, and the page shows their own trip read-only. This applies to administrators and owners too.
11. **Where trip money shows.** Hourly trip days count as worked hours inside the salary. Daily money, travel pay and the fixed extra rest days go into a new **მივლინება** column of the live salaries table and the export, and into the row total. The employee's `/payroll` shows a **მივლინება** tile with the days, the daily money and the travel time and amount.
12. **Conflicts are refused.** A person cannot be on two trips on the same day, and cannot be added to a trip on a day they have approved leave (vacation, sick or unpaid). HR first changes the leave or the other trip.
13. **Origin is the office.** Drives start from and return to the company office in force when the trip is saved; its location and version are stored with the trip. A later office move does not reroute old trips; **მარშრუტის გადათვლა** does it on request.
14. **HR can correct a drive.** When OSRM and Geoapify are both unavailable, or the road is known to be different, HR can enter one drive's distance and drive time by hand (source `manual`). The reason is optional; when left empty the fixed note "მიზეზი არ მიუთითებია." is stored, as for a cancellation. The other drives keep their routes.
15. **Cancel, never delete.** A trip is cancelled, with an optional reason (since 2026-12-18; an empty one is recorded as „მიზეზი არ მიუთითებია.“), and then pays nothing; it stays in the list and history. A trip that has started still can be edited or cancelled until the month close (task list section 9 of the [GPS travel checklist](../gps/gps-travel-pay-checklist.md)) exists; after that, a closed month refuses trip changes that touch it.
16. **Employee-facing calendar.** `/attendance` and `/manage/attendance` mark trip days with a **მივლინება** badge instead of a missing-day warning.
17. **No push notifications in the first delivery.** The clock card banner (decision 18) tells the employee on each trip day. Since 2026-12-18 members also get an in-app notification when they are added, removed, their dates change or the trip is cancelled (see [notifications](../communication/notifications.md)).
18. **Clock card banner.** On each of the person's trip days, the employee's clock card shows a shadcn Alert instead of the clock-in and clock-out buttons: **დღეს მივლინებაში ხართ** with the trip's title, today's stop and the dates, and the text "სამუშაო საათები ავტომატურად ჩაითვლება." The server also refuses a clock-in on a trip day with the same Georgian message, so an old open page or a direct call cannot record one. A person added to a trip while clocked in keeps that open session until they clock out; it is not paid on a trip day (decision 1).
19. **Multi-stop trips.** A trip has one or more stops in order, for example Tbilisi office -> Kutaisi -> Batumi -> office. A one-city trip is a trip with one stop.
    - Each stop has a place on the map and the date the crew arrives. The first stop's date is the trip's start date, and dates never go backwards; two stops may share a date (Kutaisi in the morning, Batumi by evening). HR can add, remove and reorder stops.
    - A person's first stop is the first stop reached on their first trip day, or, on a day without an arrival, where the crew already is (the last stop reached before it). Their last stop is the last stop reached on or before their last trip day. So two stops reached on the same day are both driven (changed 2026-12-17 after the browser check found the first one skipped).
    - A person's drives are: office -> their first stop on their first day; each drive between stops from their first stop to their last stop, on the arrival date of the next stop; their last stop -> office on their last day. Someone who joins at Batumi is paid office -> Batumi and Batumi -> office, not the Kutaisi drives.
    - One daily money amount for the whole trip; day pay and the rest-day +30% do not depend on the stop.
    - Separate trips per city are not used for this, because each would pay a drive back to the office that never happened.
20. **Where a trip starts** (owner decision of 2026-12-17). A trip starts from the office, or from another place HR picks on the map (for example a crew leaving from a warehouse in another city). Drives start from and return to that place and are paid from it; it is saved with the trip, and the route card names it. An office trip keeps the office point it was saved with (decision 13); switching the start reroutes only the drives that touch it.
21. **Route preview and map** (owner decision of 2026-12-17). The place picker shows the name field first, the address search with its results in a popup (so nothing below moves), a map that can be enlarged, and the road distance, time and drawn line from the previous stop or the trip's start, or any earlier point HR chooses (preview only: the paid drives always follow the stop order). The form shows the whole route on one map. Road lines come from our OSRM server, whose route geometry is switched on in `compose.osrm.yaml` for this (VPS restart in [OSRM road routing](../operations/osrm-routing.md)), then Geoapify; without either a dashed straight line is drawn with the estimate.
    21a. **Picking on the map itself** (owner decision of 2026-12-17, replaces the modals of decision 21). Places are searched and clicked on the form's own map; the name and confirm buttons appear right under it. The start choice cards are gone: a right click, or a finger held for two seconds, opens a menu at that point (add a stop here, start the trip here, start from the office), and a compact start row above the stops offers the same from the keyboard. A sheet at the bottom of the map, like a maps app route card, shows the drive time large with the distance and source, with the start of the previewed drive chosen right there, and otherwise the whole trip's total out and back.
22. **Picking people** (owner decision of 2026-12-17). Like the job crew picker: a search over name, username and job title, a role filter over the field roles (production specialists, employees and production leads by default, sales managers opt-in; HR, administrators and owners never appear), and added people marked with a green check.

## Worked example

Trip Tbilisi -> Batumi from Friday 8 January to Sunday 10 January 2027 (3 days). Friday is a working day; Saturday and Sunday are rest days. Route from OSRM: 348 km, 4 h 42 min one way (measured on 2026-12-16), so 9 h 24 min (9.4 h) both ways. Daily money 30 GEL, rest-day percent 130%.

**Hourly employee, 12 GEL/h:**

| Part        | Calculation                 | Amount     |
| ----------- | --------------------------- | ---------- |
| Friday      | 8 h × 12                    | 96.00      |
| Saturday    | 8 h × 12 × 130%             | 124.80     |
| Sunday      | 8 h × 12 × 130%             | 124.80     |
| Daily money | 3 days × 30                 | 90.00      |
| Travel      | 9.4 h × 12 (4.7 h each way) | 112.80     |
| **Total**   | 345.60 salary + 202.80 trip | **548.40** |

The 345.60 GEL of day pay counts as salary (their clock-ins on those days are not paid); daily money and travel, 202.80 GEL, go in the **მივლინება** column.

**Fixed employee, 2,100 GEL, month with 21 scheduled working days of 8 h (168 h):** day pay 2,100 ÷ 21 = 100 GEL, hourly equivalent 2,100 ÷ 168 = 12.50 GEL.

| Part        | Calculation                    | Amount     |
| ----------- | ------------------------------ | ---------- |
| Friday      | already paid by the salary     | 0.00       |
| Saturday    | 100 × 130%                     | 130.00     |
| Sunday      | 100 × 130%                     | 130.00     |
| Daily money | 3 days × 30                    | 90.00      |
| Travel      | 9.4 h × 12.50                  | 117.50     |
| **Total**   | on top of the 2,100 GEL salary | **467.50** |

**Multi-stop trip:** Monday 11 to Friday 15 January 2027, Tbilisi office -> Kutaisi (from 11 January) -> Batumi (from 13 January) -> office. Drives to and from Batumi use the 4.7 h measured from Tbilisi to Batumi; the Kutaisi drive times are illustrative, not measured. Travel only, for an hourly employee at 12 GEL/h:

| Drive             | Date       | Calculation | Amount     |
| ----------------- | ---------- | ----------- | ---------- |
| Office -> Kutaisi | 11 January | 3.5 h × 12  | 42.00      |
| Kutaisi -> Batumi | 13 January | 2.5 h × 12  | 30.00      |
| Batumi -> office  | 15 January | 4.7 h × 12  | 56.40      |
| **Travel**        |            | 10.7 h × 12 | **128.40** |

A colleague who joins on 13 January starts at Batumi: office -> Batumi on 13 January and Batumi -> office on 15 January, 9.4 h × 12 = 112.80 GEL.

## Data model

- `business_trip`: one trip. Title, `start_date` and `end_date` (company-local dates), `daily_allowance_minor` (tetri), the start (office version, or a custom place's name, and its coordinates; migration 0114), `status` (`active` | `cancelled`), `created_by`, timestamps. UUIDv7 key.
- `business_trip_stop`: one stop of a trip. `position` (order), place label and address, latitude and longitude, `arrival_date`. Unique per trip and position; arrival dates inside the trip and never going backwards (checked in the service, with a check that the date is inside the trip).
- `business_trip_drive`: one stored route between two points of a trip: from the office or a stop, to a stop or the office. `route_meters`, `route_seconds`, `route_source` (`osrm` | `geoapify` | `computed` | `manual`), `route_checked_at`, and the reason for a manual correction. Unique per trip, origin and destination, so a drive is routed once and shared by every person who makes it.
- `business_trip_member`: one person on one trip, with their own `start_date` and `end_date` inside the trip. Unique per trip and employee; a check keeps the dates inside the trip's dates (also enforced in the service).
- `business_trip_event`: append-only audit of every create, edit, member change, route recalculation and cancellation, with actor, time, reason and the changed values.
- Rate rules: `businessTrip.dailyAllowanceMinor` (default 3000) and `businessTrip.restDayPercent` (default 130) in the dated `RateRules`, read as the defaults by versions saved before they existed.
- Every table and column carries an explanation comment, per `AGENTS.md`.

## Task list

### 1. Decisions

- [x] Owner answers for decisions 1 to 9 (2026-12-17).
- [x] Owner accepted decisions 10 to 17, changed decision 2 to +30% on rest days and added decision 18, the clock card banner (2026-12-17).
- [x] Owner added multi-stop trips, decision 19 (2026-12-17).

### 2. Schema and rules

- [x] Migration: `business_trip`, `business_trip_stop`, `business_trip_drive`, `business_trip_member`, `business_trip_event`, with constraints (dates in order, stop and member dates inside the trip, positive daily money, route facts all set or all null, known route source, one drive per origin and destination) and indexes for the list (status, dates) and for payroll (member employee and dates). Verified: `pnpm db:check` clean; migration 0113 applied to the local dev database and to every isolated test database.
- [x] Permission `business_trips.manage` in `permissions.ts`, granted to `hr_manager`, `admin` and `owner`; permission tests. Verified: sidebar tests list the link for HR, administrators and owners only; integration test refuses an employee and the accountant.
- [x] Rate rules `businessTrip.dailyAllowanceMinor` (default 3000) and `businessTrip.restDayPercent` (default 130, 100 to 300) with their defaults, Zod schema and rate rule tests. Verified: `payroll-rates.rules.test.ts` (older versions read the defaults, a changed daily money is a change).
- [x] Pure rules in `src/features/business-trips/business-trips.rules.ts`: trip days per person, overlap checks, stop order and dates, each person's first and last stop and their drives with dates (decision 19), and the route plan through `planTravelLeg` from `gps-travel.rules.ts` when no provider answers. Verified: `business-trips.rules.test.ts` (dates, overlaps, drives of a full member, a late joiner, an early leaver, a one-day trip, shared drives, shape errors). The fallback plan is in the service (`routeDrive`).

### 3. Server

- [x] Zod schemas in `business-trips.schemas.ts` with Georgian messages (title, dates, ordered stops with places and arrival dates, daily money in GEL, members with dates, manual drive correction with reason). Shared by the form and the server; the shape rule runs in both.
- [x] Clock-in refusal on a trip day in the attendance clock service, with the Georgian message from decision 18, rechecked inside the clock-in transaction. In `attendance.service.server.ts` after the workday is resolved, inside the punch transaction; the attendance DB suite still passes. No dedicated test of the refusal yet.
- [x] No clock-in reminder on a trip day (found 2026-12-18: the reminder skipped approved leave but not trips, so a person on a trip was told to clock in and then refused). `checkinCandidates` in `attendance-reminder.repository.server.ts` now skips a person on an active trip that day. Verified: `attendance-reminders.integration.test.ts` with `RUN_NOTIFICATION_REMINDERS_DB_TESTS=1` (a trip member gets no reminder, a cancelled trip's member does); the test fails without the fix.
- [x] Service and repository: create, update, add or remove members, change a member's dates, cancel, recalculate the route, and the history. Permission rechecked from the stored account inside the transaction; conflicts (decision 12) checked under a lock so two saves cannot double-book a person; audit rows written in the same transaction. Verified: `business-trips.integration.test.ts` (permission, revision conflict, two saves racing for one person, approved leave refused, audit history). Leave approval also refuses a day on a trip, under the same `leave:<user>` advisory lock.
- [x] Routing on save: work out every drive the trip's members need, ask `requestTravelRoute(travelRouteProviders(), from, to)` only for drives not stored yet, outside the transaction, then store them; the fallback plan when no provider answers. A changed stop drops and reroutes only the drives that touch it. Verified: the integration test stores four drives for a trip with a late joiner and keeps the same drive rows after an edit that leaves the stops unchanged.
- [x] Server functions in `business-trips.functions.ts` and query options in `business-trips.queries.ts` (list with search, filter and pagination; detail; history).

### 4. Payroll

- [x] Read trip members per employee and month for the payroll batch. `readBusinessTripsForPayrollBatch` in `business-trips-payroll.server.ts`.
- [x] `business-trip-items.rules.ts`: hourly 8 hour days (base rate on working days, base rate × `restDayPercent` on rest days, replacing clock-in sessions on trip days), fixed extra rest days (day pay × `restDayPercent`), daily money and travel, each an automatic item with its formula and source hash. Verified: `business-trip-items.rules.test.ts` reproduces the worked example (548.40 and 467.50 GEL).
- [x] Skip GPS zone and GPS travel items of trip members on their trip days (decision 8), and missing-day and clock-in based fixed suggestions on trip days. Verified: unit tests for clock-in and GPS travel on a trip day and for the missing-day check.
- [x] Totals: hourly trip days in salary and worked time; the **მივლინება** amount in the live table, the period slices (`1/2`, `2/2`), the review sheet, the export and the employee's `/payroll`. Live table column **მივლინება**, Excel and PDF columns, half-month slices (unit test), employee tile. Trip items show in the review sheet without decision controls.
- [x] Day breakdown row **მივლინება** with the day pay, daily money and travel. Two rows: **მივლინების დღე** (hourly) and **მივლინების ანაზღაურება**.

### 5. Screens

- [x] Navigation link **მივლინება** (`business_trips.manage`) and route guards with Georgian page titles.
- [x] List page: Data Table with debounced search, status filter, URL search parameters and shared pagination, skeleton and empty state.
- [x] Create page: TanStack Form with Zod, a stop list (add, remove, reorder, arrival date) whose place picker reuses the jobs map search (Photon) and a draggable pin, a map showing the stops in order, date range picker, daily money field with the default shown, employee picker with per-person dates, Sonner toasts. Place picker: address search through the jobs Photon search plus a click on the map (not a draggable pin). The map of all stops in order came with the form redesign below.
- [x] Edit page: the same form, the route card listing each drive and the total, with **მარშრუტის გადათვლა** and a manual correction per drive, cancel with reason, history. The total (**სულ, დაბრუნების ჩათვლით**, added 2026-12-18) adds the stored drives of the whole route, start to every stop and back, so a corrected drive counts as corrected; a late joiner's or early leaver's own drive is listed but not added (`fullRouteTotal` in `business-trips.rules.ts`). Verified: `business-trips.rules.test.ts` (order, a corrected drive, a late joiner's drive left out, no total while a drive is missing), and in the browser on 2026-12-18 with a test trip office -> Kutaisi -> Batumi and a late joiner: 719 km, 9 h 53 min without the late joiner's office -> Batumi drive, the same as the map, and 10 h 33 min after correcting Kutaisi -> Batumi to 3 h while the map kept its preview. The pay preview per person moved to section 8 as optional.
- [x] Rates page: **მივლინება** section with the default daily money and the rest-day percent, in the rules and the save preview. A fifth tab **მივლინება**; rates page test updated.
- [x] Trip day badges on `/attendance` and `/manage/attendance` (decision 16), done 2026-12-18. `readBusinessTripDays` (`business-trip-presence.server.ts`) reads the trip ranges of the shown people and dates. The employee's clock card status reads **მივლინება** instead of **არ დაწყებულა**, and the line **შესვლა: ჯერ არ დაფიქსირებულა** is hidden on a trip day (the schedule and daily goal cards say so too); the management list shows a blue **მივლინება** badge with the trip as a tooltip instead of **არ დაფიქსირებულა**, or beside a session recorded on a trip day; the employee's week and month view marks trip days instead of **ჩანაწერი არ არის**. The employee's recent list only lists days with sessions, so it has no missing days to replace. Verified: `attendance-overview.test.tsx` (status), `company-attendance-pages.test.tsx` (list row and week view), `business-trips.integration.test.ts` (trip days read, gone after cancelling), and in the browser on 2026-12-18 at the local dev server with the same test trip (17 to 19 December): the list row showed only **მივლინება** with the trip as a tooltip, the week view marked the three days, and the signed-in account's clock card showed the badge and the banner. The browser check found the clock card's "not recorded yet" line and a wrapping trip name in narrow day cells; both fixed. The test trip and its rows were deleted afterwards.
- [x] Clock card banner (decision 18): a shadcn Alert with the trip's title, today's stop and the dates in place of the clock-in and clock-out buttons on the person's trip days, on `/attendance` and the dashboard clock card; the clock read returns the current trip. Verified: `attendance-overview.test.tsx` (banner replaces clock-in; an open session can still be finished).

- [x] Form redesign (decisions 20 to 22): two columns (basics and people on the left, the route with its map on the right), a sticky save bar with the stop and people count, the start choice cards, the overview map of all legs, the place picker (name first, results popup, enlarge, route preview with start selector and line), and the people picker with roles and checkmarks. Verified in the browser on 2026-12-17 at 1440 px (dark theme): two stops through the search, the preview from the previous stop and from the office, the dashed fallback line, enlarging, the overview of all legs, two people added with checkmarks, saving and the edit page layout. Found and fixed there: two stops on one day skipped the first stop's drives. Not seen live: a road line (the local `.env` has no OSRM address); covered by the routing tests.
- [x] Trip start (decision 20): migration 0114 (`origin_label`, nullable office version), the save and recalculation rules, labels in the route card and payroll. Verified: integration test (custom start, its drive labels, switching back to the office reroutes only the start's drives).
- [x] Route preview server function and road lines: `requestTravelRouteLine` (OSRM full GeoJSON, then Geoapify geometry, then the plain route without a line), lines thinned to at most 2000 points by Douglas-Peucker so corners stay on the road (2026-12-18: OSRM's `simplified` overview kept about 33 points for 353 km and the line crossed fields between them), `compose.osrm.yaml` without `ROUTE_GEOMETRY` switched off. Verified: routing unit tests and the integration test of the straight-line estimate and its permission. Still to do on the VPS: restart OSRM with the new file (steps in the OSRM guide).

### 6. Guide and documentation

- [x] `/manage/guide` topic **მივლინება** (id in `guide.schemas.ts`, icon, shortcut) with the worked examples above, including a multi-stop trip and a late joiner; `guide.test.tsx` passing. `guide.test.tsx` passes.
- [x] `docs/payroll/payroll.md` section on business trip pay; `docs/standards/application-routes.md` and `docs/access/authorization.md` entries.

### 7. Verification

- [x] Unit tests: rules (days, rest days, per-person dates, stop order, first and last stop per person, drives and their dates, a trip across two months, overlaps), schemas, payroll items (hourly, fixed, rest days at the rest-day percent, partial employment, salary change mid-trip, GPS skipped), totals, the employee view, the clock card banner and the clock-in refusal on a trip day. Done 2026-12-18: partial employment (joining and leaving mid-trip, unpaid days and their drives left out) and a salary change mid-trip (hourly raise, hourly to fixed) in `business-trip-items.rules.test.ts`; the clock-in refusal, the clock card's trip and clock-in again after cancelling in `attendance.integration.test.ts` (`RUN_ATTENDANCE_DB_TESTS=1`).
- [x] `RUN_MONTHLY_DB_TESTS=1` integration test: create, conflict refusal, concurrent double-booking, each drive routed once and shared, a changed stop rerouting only its drives, edit and reprice, cancel, audit rows, unauthorized and out-of-permission calls. Done 2026-12-18 with a moved stop: its two drives are new rows with a new route, the unchanged drive out keeps its row and HR's correction.
- [x] Browser check of the list, create, edit, rates section and a salary row, with test rows removed afterwards. Done on 2026-12-17 at the local dev server (dark theme, narrow window): list and empty state, create with two stops through the address search, member picker, route card with recalculation and a manual correction (validation message shown), edit keeping the corrected drive, rates tab with the save preview (not saved), and the live salary row (196,55 ₾ for three days, checked by hand: 30 ₾ a day plus drives at 3,500 ₾ / 243 h = 14.40 ₾/h; Saturday is a working day in this company's schedule, so no rest-day pay). Found and fixed: primary link buttons inherited the text color (`styles.css`), and required trip dates showed a clear button. Not seen live: the clock banner (the signed-in account was clocked in, which correctly keeps the finish button). The test trip and its rows were deleted afterwards.
- [x] `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm db:check` and `pnpm build`. Run on 2026-12-17: lint and types clean, `pnpm test` 1504 passed, all DB suites with every `RUN_*_DB_TESTS` flag 417 passed (after fixing the jobs suite truncate list, broken since the GPS travel tables), `pnpm build` succeeded.

### 8. Later, optional

- [x] Pay preview per person on the trip page: before saving, each person's day pay, daily money, travel and total. Done 2026-12-18: the **ანაზღაურება** card on the create and edit form, button **გამოთვლა**. `previewBusinessTripPay` (POST, `business_trips.manage` plus `payroll.read.all`) plans the drives like a save without storing them and prices them with payroll's `buildBusinessTripItems` per month (`src/features/payroll/server/business-trip-pay-preview.server.ts`). A change to the form marks the result out of date. People without a salary agreement show their unpaid days. Evidence: unit test of the pricing across two months (hourly, fixed, no salary); DB test that the preview stores nothing, refuses other roles and matches live payroll after saving; browser check on a 4-day Kutaisi and Batumi trip (fixed rest days 168.52 and 2 × 84.78 GEL, daily money 30 to 40 GEL repriced after the stale badge, nothing stored).
