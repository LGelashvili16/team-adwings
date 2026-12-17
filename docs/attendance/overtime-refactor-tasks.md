# Overtime, night clock-out and GPS job departure: task list

Working checklist for the overtime refactor requested on 2026-12-15. Mark an item `[x]` only after it is implemented and verified, and note how. Items under **Waiting for a decision** are not started until the product owner chooses.

Behavior reference: [attendance review](attendance-review.md), [automatic checkout tasks](attendance-auto-checkout-tasks.md), [payroll](../payroll/payroll.md), [notifications](../communication/notifications.md), operating guide at `/manage/guide`.

## Terms used below

- **Scheduled end**: the end of the employee's shift that day, or an approved early leave time.
- **After-hours session**: a session that starts after the scheduled end (19:00 on a day without a schedule) or between 00:00 and 05:00 outside a scheduled shift. It closes at the morning clock-out time (10:00) if the employee forgets, and always goes to review. Today it is `cutoff_kind = 'after_hours'`.
- **Evening premium time**: time after 21:00. Hourly salaries already earn +10% from 21:00 (the evening band of `/manage/payroll/rates`, 110% by default) and +30% from 00:00 (night band). Overtime itself is not tied to 21:00.
- **Night clock-out window**: 00:00 to 10:00 company time.

## Decisions recorded on 2026-12-15

1. The clock button keeps its current names ("სამუშაოს დაწყება" and "სამუშაოს დასრულება"). Overtime does not rename it.
2. ~~Overtime starts at 21:00. From 21:00 an open session shows an "ზეგანაკვეთური" badge.~~ Replaced by decisions 9 and 16: overtime is not tied to 21:00, and the badge uses the premium wording.
3. An employee who ends an after-hours session between 00:00 and 10:00 cannot clock in again for 3 hours. Before 00:00 they may end and start after-hours sessions as often as they want. The first start after 00:00 is allowed. The finish confirmation shows a yellow alert about the lock before they confirm.
4. A forgotten after-hours session is closed at 10:00 and counts 0 hours until HR decides. The employee is paid only the scheduled hours they actually worked. HR confirms, and the employee sees a message explaining this.
5. The 10:00 block stays: clock-in is blocked until HR unblocks it, also on a working day. The employee must contact HR.
6. Morning loophole: an employee who ends the previous night's session themselves in the morning gets the same 3-hour lock (decision 3) and the session goes to HR review. The employee does not type their own end time.
7. ~~Travel to a job is not paid in full. Only the existing GPS allowance (20 minutes per stay) covers it.~~ **Superseded on 2026-12-16** by [GPS travel pay](../gps/gps-travel-pay-tasks.md): road time between the office and job sites is paid when the month's rules turn it on, and the allowance stays.

## Decisions recorded on 2026-12-15 (second round)

8. D1 accepted: 21:00 is a fixed company time on working days. It is edited as the evening band start of the payroll rate rules, which hourly pay already uses (see task B).
9. Overtime does not start at 21:00. Fixed-salary overtime keeps today's rule (more than 15 minutes past the shift, held for approval). From 21:00 a fixed salary also gets a +10% premium proposal, using the evening and night percentages of the rate rules. It is held for HR, and the employee never sees it while it waits. HR may void it and write one manual bonus at month end instead.
10. The 19:13 bug is fixed first (task A).
11. D3 accepted: only an after-hours session can create the 3-hour lock. The lock blocks every clock-in for 3 hours, ends by itself, and HR can lift it earlier.
12. A forgotten session counts 0. HR can still confirm the recorded hours (keep the automatic end) or set the real end, so HR can always undo the zero.
13. D5 accepted: the unblock form also lets HR record when the employee really arrived that morning.
14. D4 accepted: a stop longer than 10 minutes ends a trip.
15. D6 accepted: an office location is added to the jobs map with its own pin color and zone, editable from that page (task H). GPS uses it to end an after-hours session when the job vehicle leaves the office.
16. Q1 accepted: the badge on an open session reads "საღამოს დანამატი" from 21:00 and "ღამის დანამატი" from 00:00. The word "ზეგანაკვეთური" stays only for real overtime: the fixed-salary item for time past the shift and the approved outside-schedule badge in attendance review.
17. The fixed-salary night premium leaves out early arrivals: a session that starts between 05:00 and the daytime start (10:00) earns premium time only from 10:00. Night work that began before 05:00 still counts.
18. A fixed-salary employee's own payroll page shows only the fixed salary, manual bonuses, premiums and fines, and the hours worked beyond the schedule. Automatic extras (rest-day bonus, overtime, evening and night premium) are never shown as money, percentage or formula, also after approval. HR may later move all fixed-salary extras to manual bonuses and premiums.
19. Automatic fixed-salary extras are suggestions only and count in no total. HR pays extra work by converting a suggestion into an ordinary manual bonus or premium line, or declines it, so HR, the export and the employee always show the same total.
20. Q2 accepted: in the GPS fallback, walk back over stops shorter than 60 minutes to the first departure after the session started. When no clear trip start is found, the session is only flagged for review, never closed.
21. Q3 accepted: HR, administrators and owners with `payroll.gps.review` correct the crew of a recorded GPS visit with a reason and an audit entry (task I).

## Tasks

### A. Fix the 19:10 / 19:13 case (needed by every other step)

- [x] A session that starts at or after the scheduled end is an after-hours session. Before the fix a clock-in at 19:13 got the 19:15 evening cutoff and was closed after 2 minutes, with the 15-minute warning sent immediately. `automaticCheckoutCutoff` now uses the scheduled end, not the scheduled end plus the allowance, to separate evening from after-hours. The allowance still applies to a session that started before the shift ended. Done 2026-12-15; schema comments, guide topic "ავტომატური გასვლა" and `docs/attendance/attendance-review.md` updated.
- [x] Unit tests: 18:13 start after an 18:00 end is after-hours with the 10:00 cutoff; a start at the end itself is after-hours; 17:59 and an early 08:00 start keep the 18:15 cutoff; night shifts unchanged; a day without a schedule keeps the 19:00 boundary. Verified by `attendance.rules.test.ts` (all pass).
- [x] Integration test: a 19:30 clock-in inside a 60-minute allowance is stored as after-hours with the next morning cutoff. Verified by the attendance database suite. The 15-minute warning needs no separate test: it fires only within 15 minutes of the stored cutoff, which is now the next morning.

Unrelated failure found while verifying, fixed on 2026-12-15: `attendance.integration.test.ts` "lists all attendance accounts..." expected the directory row keys without `gpsZone`, which commit fa7b055 added. The test now expects the key and a `null` value for an employee outside every GPS zone.

### B. 21:00 badge and fixed-salary evening premium

- [x] 21:00 and 00:00 come from the clock-in bands of the payroll rate rules (`/manage/payroll/rates`), not from a new attendance setting. Hourly pay already used them, so one dated setting now drives hourly pay, the fixed premium and the badge, and they cannot drift apart (replaces the attendance-rules setting of decision 8). Done 2026-12-15.
- [x] Premium badge for HR only (changed 2026-12-15 at the owner's request): the employee clock card shows no premium badge. `/manage/attendance` shows "საღამოს დანამატი +10%" from 21:00 and "ღამის დანამატი +30%" from 00:00 on working hourly employees (`readWorkingPremiums`) on every day except a day off. Fixed salaries get no badge (changed 2026-12-16), because their premium is only a held payroll proposal. Only HR, administrators and owners (`attendance.read.all`) receive it; team supervisors do not.
- [x] Employee session list badge: not built, because employees do not see the premium badge.
- [x] Fixed salary: `fixed_evening_premium` item per local date (`fixed-evening-premium.rules.ts`), priced at the hourly equivalent times (evening percentage - 100%) and (night percentage - 100%), held with `overtime_needs_approval`, hidden from the employee while it waits (`isFixedExtraItemKind`), and paid with the attendance bonus once approved. Fixed overtime is unchanged. Migration `0104_fixed_evening_premium.sql` allows decisions on the new kind.
- [x] Tests: `fixed-evening-premium.rules.test.ts` (before 21:00, across 21:00, across 00:00, rest day, approval, employee view, moved bands, no premium, hourly salary), and an attendance database test for the directory badge, its HR-only access and its absence from the employee overview. Guide topic "ხელფასი" and `docs/payroll/payroll.md` updated.

### B2. Fixed-salary follow-ups (decisions 17 and 18)

- [x] Early arrival: `premiumStartMs` in `fixed-evening-premium.rules.ts` starts premium time at 10:00 for a session that starts between 05:00 and 10:00. Test: 08:30 arrival earns nothing, a 02:00 after-hours start earns 8 night hours. Done 2026-12-15.
- [x] Employee payroll page and dashboard card: `ownPayrollView` (replaces `withoutHeldFixedBonuses`) removes automatic fixed extras from items, days, breakdown and review markers; the total is salary plus manual lines; "განრიგზე მეტი" hours on the salary tile and fixed day cards; no day-part rows or rates on fixed days. Tests in `live-payroll.rules.test.ts`, `my-live-payroll.test.tsx` and the dashboard widget test.
- [x] HR and employee totals match (decision 19): automatic fixed extras count in no total; HR pays one with **ბონუსად დამატება**, which writes a manual bonus or premium line and a `converted` decision in one transaction (migration 0105). Earlier approvals return to review with `auto_approval_retired`. `autoBonusMinor` and `attendanceBonusMinor` removed. Tests: rule tests, `live-payroll.rules.test.ts`, and the payroll integration test (conversion, double-conversion refusal, matching totals). Done 2026-12-15.

### C. 3-hour lock after a night clock-out

- [x] Store a timed clock-in lock when an employee ends an after-hours session between 00:00 and 10:00 (company time). `attendance_night_lock` (migration 0106) holds `clocked_out_at` and `ends_at` three hours later; `nightLockWindowStart` opens the window at local midnight of the morning the session would close. Done 2026-12-15.
- [x] Scheduled night shifts and ordinary shift sessions never create the lock: only `cutoff_kind = 'after_hours'` qualifies. Database test with a shift scheduled from 01:00.
- [x] Clock-in checks the lock on the server after the employee row lock, with "შესაძლებელია HH:MM-დან" (assisted: a hint to lift it first).
- [x] Clock card: disabled button and a warning with the end time; the attendance query refetches one second after the end.
- [x] Finish confirmation: the yellow alert appears only inside the window, with the live end time, from `openSession.nightLockFrom`. The after-hours notice also mentions the lock.
- [x] Morning loophole: covered by the same window; the session stays pending review as every after-hours session does. No self-typed end time exists.
- [x] HR, administrators and owners are exempt (checked from the stored account at clock-out). A clock-out by HR for the employee creates no lock either.
- [x] HR can lift the lock early from the employee's attendance page (**შეზღუდვის მოხსნა**), audited as `attendance.night_lock_lifted`, with a notification to the employee.
- [x] Tests: `attendance.integration.test.ts` (23:50 no lock, a new start at 23:55, 00:10 lock until 03:10, concurrent clock-in refused, self and assisted clock-in at 02:00 refused, HR lift with permission checks and audit, a second lock ending by itself at 05:30, exempt, assisted and scheduled night shift without lock); rule tests in `attendance.rules.test.ts`; clock card and confirmation tests in `attendance-overview.test.tsx`. Guide section "ღამით დასრულების შემდეგ 3-საათიანი შეზღუდვა" and `docs/attendance/attendance-review.md` updated.

### D. Forgotten after-hours session counts 0 until HR decides

- [x] When the server closes an after-hours session at 10:00, its time counts 0 until HR decides. Checked first: before this change an hourly needs-check day still added the whole forgotten night to the month total (only its review status was held). Now one SQL check, `awaitingClockUnblockSql` in `attendance-counted-time.server.ts` (an unlifted clock block for the session), drives the employee day and week totals, the HR directory worked time, the HR employee page totals, timesheets and payroll. Payroll shortens the session to its start in `createMonthContext`, so hourly pay, fixed overtime, the rest-day bonus, the evening premium and GPS overlap see no time, and flags the day `forgotten_session_uncounted`. Done 2026-12-15.
- [x] HR can undo the zero: lifting the block makes the session count with the end HR kept (recorded hours) or corrected (real hours), audited as before (`attendance.corrected`, `attendance.clock_unblocked`). The changed payroll fingerprint returns earlier payroll decisions on that day to review.
- [x] Unblock form: **დღევანდელი მოსვლის აღრიცხვა** switch with an arrival time. The server creates an open session from it in the same transaction, with the schedule and automatic clock-out of a normal clock-in (`scheduledSessionValues`, now shared with clock-in), request id = block id, audited as `attendance.created` with the unblock reason. Refused before the forgotten session's final end, in the future, more than `maxOpenHours` ago, or overlapping any session; a refusal rolls back the whole unblock.
- [x] The day keeps the scheduled-hours session the employee actually recorded; only the forgotten session is zero (the check is per session).
- [x] Employee clock-block alert and block notification: the forgotten session was not counted, only the scheduled hours actually worked count, and HR will check it. The recent-attendance row and the employee's day sessions sheet show **დავიწყებული სესია არ ჩაითვალა**.
- [x] Employee payroll day card shows the same explanation (`forgotten_session_uncounted` reason, replacing the generic automatic-close reason on that day).
- [x] HR unblock sheet shows a warning that the session counts 0 until saved; HR's session list shows **არ ითვლება HR-ის გადაწყვეტილებამდე**; the HR block notification says so too.
- [x] Tests: `forgotten-session.rules.test.ts` (hourly pays only the shift while blocked, corrected and kept ends after the unblock, fixed overtime absent while blocked and 3 hours after a 23:00 end); `attendance.integration.test.ts` (day total excludes the session until the unblock, arrival refusals, arrival session with its evening cutoff and normal clock-out, overlap refusal rolls back); `clock-unblock-form.test.tsx`; the blocked clock card in `attendance-overview.test.tsx`; unblock schema cases in `attendance.review-rules.test.ts`. Guide topic "შესვლა დაბლოკილია", `docs/attendance/attendance-review.md` and `docs/payroll/payroll.md` updated.

Browser check of task C on 2026-12-15 (admin account, test lock inserted by hand and removed afterwards): the clock card showed the disabled start button and "სამუშაოს ხელახლა დაწყება შესაძლებელია 21:49-დან", and the warning cleared by itself at 21:49 without a reload. Not seen in the browser: the finish warning and lock creation (admin accounts are exempt) and the employee's lift notification.

### H. Office location (before task E)

- [x] One company office location: `company_office` (migration 0107) appends a revision with the point, the zone diameter, its author and time, like the job geofence setting. Only administrators and owners may save it (`manage.access` and `company.configure`, decided on 2026-12-15; supervisors and HR, who manage GPS, may not); every jobs map reader can read it. Done 2026-12-15.
- [x] Jobs map: teal office pin with a building icon and a teal zone circle. Administrators and owners set or move it from the map context menu (right click or long press: **ოფისის მონიშვნა** / **ოფისის აქ გადატანა**) and change the diameter from the pin, in a dialog with the picked point and the diameter field. Legend entry **ოფისი და მისი ზონა**; the geofence switch hides the office zone too.
- [x] GPS presence task: `processGpsOfficePresence` records confirmed office exits and entries (`gps_office_crossing`) for every enabled tracker with the job zone dwell rules (3 minutes inside, 5 minutes outside, sleep never exits). The first fix of a tracker, or the first after the office moves, only sets the starting state. GPS retention keeps the crossing fixes. Tests: `gps-office.rules.test.ts`, the office case in `gps-geofence-presence.integration.test.ts` (exit and entry times, retry, office move, retention), the office service case in `jobs.integration.test.ts` (permissions, Georgia check, concurrent saves, revisions) and the office pin case in `jobs-map.test.tsx`. Guide topic "GPS" section "ოფისი რუკაზე" and `docs/gps/gps-implementation-plan.md` updated.

### E. GPS job departure ends the after-hours session

- [x] Main trigger: the employee has an open after-hours session, is in the crew (`job_employee`) of an active job, and that job's tracker leaves the office zone (a `gps_office_crossing` exit after the session started). The session ends at the office exit time. `processGpsJobDepartures` runs in the GPS presence task after the job and office zones. Done 2026-12-15.
- [x] Fallback when the vehicle did not leave through the office zone: on the first recorded job zone visit with the employee in its crew after the session started, end the session at the start of the trip that ended there (`findJobTripStart`, reusing the GPS history's trip and stop split at `gpsMovingSpeedKmh`, with stops under 10 minutes inside the trip). It waits one run while the tracker's office exit is still being confirmed, so the office exit wins.
- [x] Longer stops on the way (decision 20): walk back over stops shorter than 60 minutes to earlier trips that started after the session; a 60 minute or longer park ends the walk, and a trip that started before the session ends it at the departure after the stop (the pickup case). The stops walked over are stored and listed for HR on the session.
- [x] If the trip that reached the job started before the session did, or no clear departure is recorded (no standstill right before it, for example the tracker was silent), the session stays open and is flagged for review (decision 20 adjustment).
- [x] The closed session is provisional and pending review; no clock-in block and no 3-hour lock, because the system closed it. Each session is handled once: `attendance_gps_departure` (migration 0108) keeps the trigger, outcome, departure, flag reason, crossing or visit and stops.
- [x] Notify the employee: the session ended at HH:MM when the job vehicle left the office (or set off for the job), and GPS counts the time on site. HR's session list and the employee's day sessions show **GPS-ით დასრულდა** with the departure; HR also sees the stops and **GPS: გასვლა გადასამოწმებელია** with the reason for a flagged session. The session's "recorded by" reads **სისტემა (GPS)**.
- [x] Travel stays unpaid apart from the GPS allowance (decision 7): the session ends at departure and only the job zone visit pays. **Superseded on 2026-12-16:** the session still ends at departure, and the drive from there is paid as GPS travel ([GPS travel pay](../gps/gps-travel-pay-tasks.md)).
- [x] Tests: `attendance-gps-departure.rules.test.ts` (short trip, long trip with traffic pauses, 20 minute shop stop walked over and listed, park over an hour, pickup after a drive that began before the session, trip before the session, tracker silent during the trip, departure without a standstill); `gps-geofence-presence.integration.test.ts` (office exit closes the crew member's session once, not one started after the exit or of someone outside the crew, no block, no lock, one notification; fallback closes at the trip start and flags a trip that began before the session, once); `gps-departure-note.test.tsx`. Guide topic "GPS" section "სამუშაოზე გამგზავრება სესიას ასრულებს".

### F. Documentation and guide

- [x] `/manage/guide`: attendance and payroll topics explain the overtime badge, the 3-hour lock, the forgotten-session rule and the GPS departure close, each with a real example. Done 2026-12-16: each task added its section with an example ("საღამოს და ღამის დანამატი", "ღამით დასრულების შემდეგ 3-საათიანი შეზღუდვა", "დავიწყებული სესია 0 საათად ითვლება", "სამუშაოზე გამგზავრება სესიას ასრულებს", "GPS ვიზიტის შემსრულებლების შესწორება"); the final pass links them across topics: the night lock in "შესვლა და გასვლა", GPS-closed sessions in "გადამოწმება და შესწორება", and a payroll section "დავიწყებული და GPS-ით დასრულებული სესიები" with an example. `guide.test.tsx` passes.
- [x] Update `docs/attendance/attendance-review.md`, `docs/payroll/payroll.md` and `docs/communication/notifications.md`. Review and payroll were updated with each task; the final pass adds crew corrections and GPS-closed sessions to `docs/payroll/payroll.md`, and the night lock lift, the GPS departure close and the 0-hour forgotten session to `docs/communication/notifications.md`.
- [x] Mark the superseded statements in `docs/attendance/attendance-auto-checkout-tasks.md`: ten statements marked **Superseded** or **Changed** with the task or decision that replaced them.

### G. Verification

- [x] `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, and the attendance, reminder, payroll and GPS database suites. Done 2026-12-16 after task I and the documentation pass: lint, types and `db:check` clean; 1428 unit tests; every `RUN_*_DB_TESTS` suite (19 files, 393 tests, including attendance, security, reminders, payroll, GPS presence and jobs); the GPS registry suite on a disposable database (5 tests); and a production build.
- [x] Browser check of the clock card (badge, lock alert, finish confirmation, block alert), the HR unblock and early-lift flows, and the employee payroll day card. Done 2026-12-16 on the local data: the lock alert with its end time on the clock card, clearing by itself at the end without a reload (a 90 second test lock); the HR early lift (task C, 2026-12-15); the block notice with the 0-hour note, the unblock sheet with its warning, arrival switch and optional reason, and the unblock (a test block on an existing session, end kept); the GPS crew correction sheet; the employee payroll page with hours only. Not seen live: the premium badge, which appears only from 21:00 on working employees, and the finish warning and lock creation, which need a non-exempt employee finishing at night; component and database tests cover them.

## Waiting for a decision

- [x] D1 to D6 decided on 2026-12-15 (decisions 8 to 15 above).
- [x] **Q1. Badge wording from 21:00.** Accepted on 2026-12-15 as decision 16.
- [x] **Q2. Stops longer than 10 minutes in the GPS fallback.** Accepted on 2026-12-15 as decision 20: in the fallback only, walk back over stops shorter than 60 minutes to the first departure after the session started (task E). The main trigger, the office exit, is not affected by stops. Travel and stops stay unpaid (decision 7, superseded on 2026-12-16 by paid GPS travel) unless HR gives a stop back in review. Adjustment: when the walk-back finds no clear trip start, the session is not closed, only flagged for review.
- [x] **Q3. Wrong crew on a job (task I).** Accepted on 2026-12-15 as decision 21: HR, administrators and owners who review GPS pay (`payroll.gps.review`) replace, add or remove a person on a recorded GPS visit, with a required reason and an audit entry. The new person gets the same entry, exit and on-site seconds, because the times belong to the vehicle, not the person. On 2026-12-16 the owner made the reason optional; an empty one stores a default note.

### I. Correct the crew of a recorded GPS visit (proposal Q3)

- [x] HR, administrators and owners with `payroll.gps.review` replace or remove a crew member of a GPS visit, or add a missing one, with an optional reason (changed from required on 2026-12-16; an empty one stores a default note), from **შემსრულებლები** on the GPS item of the payroll review sheet. Audited in `gps_job_visit_crew_change` (migration 0109) with actor, visit, removed and added employee. Done 2026-12-16.
- [x] The new person gets the visit's entry, exit and on-site seconds. The removed person's row is kept with outcome `removed` and stops counting, so nothing is deleted.
- [x] Payroll recomputes from the corrected crew: the overlap rule applies to the new person, and the crew row's `revision` joins the GPS fingerprint, so the removed person's approval stops counting and is never reused after a re-addition. A finalized or already paid month refuses the change (`assertPayrollMonthOpenFor`).
- [x] A visit still open: saving the job's assigned employees updates the open visit's crew at once (`syncOpenVisitCrew`), logged with source `job_assignment`.
- [x] A session task E closed for the removed person because of this visit (its job arrival close, or the same job's office exit in the 12 hours before entry) returns to review, marked `crew_corrected_at` and audited; the new person's session is not closed after the fact.
- [x] Tests: `gps-geofence-presence.integration.test.ts` (replace, add back with a stale approval, remove a non-member, add a member, own pay refused, paid month refused, permission checks, change log and read view; departure back to review; open visit following a job crew change, idempotent); `gps-visit-crew-sheet.test.tsx`; the crew button in `live-payroll-page.test.tsx`. Guide topic "GPS" section "GPS ვიზიტის შემსრულებლების შესწორება" and `docs/gps/gps-implementation-plan.md` updated.
