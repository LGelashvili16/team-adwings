# Automatic checkout and clock-in block: task list

Working checklist for the automatic checkout refactor (evening and morning clock-out, clock-in block, HR unblock) and its follow-ups. Mark an item `[x]` only after it is implemented and verified, and note how. Items under **Waiting for a decision** are not started until the product owner chooses.

Behavior reference: [attendance review](attendance-review.md), [notifications](../communication/notifications.md), operating guide at `/manage/guide`.

Statements marked **Superseded** or **Changed** below were replaced by the overtime refactor of 2026-12-15 and 2026-12-16; [the overtime task list](overtime-refactor-tasks.md) records the current behavior and its decisions.

## Delivered in the first round (2026-12-12)

- [x] Evening clock-out at 19:00 or the later scheduled end; 19:00 on days without a schedule. Verified by unit tests for 18:00, 20:00, day-off and DST cases.
- [x] Session started at or after the evening clock-out, or between 00:00 and 05:00, closes at the morning time (10:00) with review and a clock-in block. Verified by reminder integration tests. **Superseded on 2026-12-15 (task A of [the overtime task list](overtime-refactor-tasks.md)):** a session that starts at or after the scheduled end, not the evening clock-out, is after-hours.
- [x] Evening and morning times editable in the attendance rules tab with Georgian Zod validation. Verified in the browser (11:00 rejected).
- [x] Clock-in block table, unblock sheet with the real end time and audit, employee notification. Verified by integration tests (denied, self, allowed, stale).
- [x] Blocked badge, `attendance=blocked` and `attendance=needs-check` directory filters. Verified in the browser.
- [x] 10:00 block notification to the employee, HR and assigned reviewers with a link to the employee's attendance page. Verified by reminder integration test. **Changed on 2026-12-15 (task D of [the overtime task list](overtime-refactor-tasks.md)):** the closed session counts 0 hours until HR unblocks, and the notices say so.
- [x] Employee clock: disabled start button and the "მიმართეთ HR-ს" alert with the blocking session. Verified by component code and type check; seen live on the real 10:00 block.
- [x] Operating guide at `/manage/guide` for HR, admin and owner (`guide.read`). Verified in the browser on desktop and mobile.
- [x] Migrations 0099 and 0100 applied to the local development database. Verified by a read-only schema check.

## Second round (requested 2026-12-12)

### Clock-in block

- [x] Do not block HR, admin and owner (holders of `attendance.correct.all`). Their after-hours session still closes at the morning time, stays pending and notifies the other reviewers. Verified by the reminder integration test (no block row, `after-hours-checkout:` notices, warning without the block threat).
- [x] Keep blocking for both salary types (decision; no code change).
- [x] Make the unblock reason always optional. An empty reason stores a default Georgian note so the audit stays complete. Verified by the attendance integration test (default note in the audit) and schema tests.

### "გადასამოწმებელი" (needs check)

- [x] Mark every evening automatic checkout as needs check (no block), because the real departure time is unknown. Verified by unit and directory integration tests. Superseded on 2026-12-18: after the evening rest period was added it is no longer flagged by itself; see [attendance review](attendance-review.md).
- [x] Payroll treats evening automatic checkouts like other automatic closes: the day item needs review. Verified by `month-context.rules.test.ts`.
- [x] Mark sessions with more than 15 minutes outside the schedule (beyond the early-start grace before the start, plus any time after the end) as needs check. Verified by unit tests (18:15 not flagged, 18:16 flagged, early and combined cases). Superseded on 2026-12-18: early arrival is checked on its own beyond 35 minutes and late time beyond 15 minutes, no longer added up.
- [x] Keep the directory SQL filter and the TypeScript rule in step, with tests. Verified by the directory integration test (16 vs 10 minutes, evening close, decided session).

### Night shifts

- [x] A session that starts inside the day's scheduled hours is never after-hours, even between 00:00 and 05:00. Verified by unit tests and the attendance security integration test.

### Employee payroll

- [x] Show a "გადამოწმებაშია" badge, the plain reasons and a "contact HR" note on each day card of the employee's own payroll page. Verified by `my-live-payroll.test.tsx`.
- [x] For fixed salaries, explain on the day card when the worked time exceeds the schedule that extra hours are not added automatically. Verified by `my-live-payroll.test.tsx`. **Superseded on 2026-12-15 (decision 18 of [the overtime task list](overtime-refactor-tasks.md)):** fixed-salary day cards show only the hours beyond the schedule ("განრიგზე მეტი"), no rates or amounts.

### Guide and agent instructions

- [x] Update every guide topic for the second-round changes and correct the payroll statements (see the correction below). Verified by the guide test.
- [x] Add missing guide topics for existing features: timesheets, jobs, teams, announcements and complaints. Verified by the guide test.
- [x] Add a rule to `AGENTS.md`: update the guide content whenever a workflow changes.
- [x] Update `docs/attendance/attendance-review.md` and `docs/communication/notifications.md`.

### Verification

- [x] Unit and integration tests for every item above, lint, type check. Full unit suite, attendance, reminder, security and payroll database suites pass, except three device-approval tests that were already failing before this work.
- [x] Browser check of the unblock sheet with an optional reason, the needs-check badges and the employee payroll day card. Verified on 2026-12-12 with the real blocked employee and the employee payroll page.

## Correction recorded on 2026-12-12

Earlier answers and the first guide text said that time outside the schedule is not paid until approved. That is wrong for payroll: hourly pay prices all recorded time in its day-part bands, and an item marked "გადასამოწმებელია" still counts in the live total until a reviewer voids or corrects it. Attendance's overtime approval (`approved_outside_seconds`) is not used by payroll; only a rejected attendance session is left out. Fixed salaries do not pay extra hours on scheduled days; only the rest-day bonus and manual bonuses or premiums add to them.

## Third round (requested 2026-12-12)

- [x] Browser check of the second round: blocked badge and filter, optional unblock reason, guide topics, employee payroll day notes.

### Automatic checkout at the schedule end

- [x] On a scheduled day the evening checkout is the scheduled end plus an allowance (15 minutes by default since 2026-12-12, migration 0102, 0 to 240, editable next to the evening and morning times). Days without a schedule keep the evening time (19:00). Verified by unit tests, the attendance integration test and the settings card in the browser.
- [x] A session started after that cutoff is after-hours, as before. Verified by unit tests. **Superseded on 2026-12-15 (task A of [the overtime task list](overtime-refactor-tasks.md)):** after-hours starts at the scheduled end, and the allowance only covers a session already running then.

### Fixed salary bonuses need approval

- [x] Every fixed-salary rest-day bonus (day and hour basis) is a proposal: counted only after HR or an administrator approves or adjusts it. Verified by evaluate-month, rates and payroll integration tests. **Superseded on 2026-12-15 (decision 19 of [the overtime task list](overtime-refactor-tasks.md)):** automatic fixed-salary extras never count; HR pays one by converting it into a manual bonus or premium line.
- [x] New payroll item "ზეგანაკვეთური სამუშაო" for fixed salaries: time worked beyond the scheduled shift by more than 15 minutes, priced at the hourly equivalent (monthly salary divided by the month's scheduled hours), held until approved. HR can change the amount when approving. Verified by `fixed-month-base.rules.test.ts`. **Superseded on 2026-12-15 (decision 19 of [the overtime task list](overtime-refactor-tasks.md)):** the overtime item is a suggestion that counts only once HR converts it into a manual line.
- [x] The employee's own payroll does not show pending fixed bonuses or their review reasons; approved ones appear in the bonus amount. Verified by `live-payroll.rules.test.ts`. **Superseded on 2026-12-15 (decisions 18 and 19 of [the overtime task list](overtime-refactor-tasks.md)):** the employee never sees automatic extras as money, approved or not; converted lines appear in the bonus or premium totals.
- [x] Hourly payroll days with a session that attendance marks as needs check are held for review in payroll as well. Verified in the browser (the hourly row shows two held days) and by the shared rule tests.

### Early leave request

- [x] New request type "ადრე წასვლა": one date and a leave time, reviewed by HR like other requests. Verified by the leave integration test and the form in the browser.
- [x] After approval the approved time becomes that day's scheduled end for the employee's sessions: leaving then is not an early finish, a clock-out more than 15 minutes later is marked needs check, and a forgotten clock-out closes at that time plus the allowance. Verified by the attendance integration test.

### Unpaid leave request

- [x] New request type "უხელფასო შვებულება" with a date range, reviewed by HR, no balance charge. Verified by the leave integration test.
- [x] Approved unpaid leave removes its scheduled working days from the fixed salary: monthly salary times paid working days divided by the month's working days. Hourly pay has no recorded time on those days, so nothing changes there; no missing-attendance flag. Verified by `fixed-month-base.rules.test.ts`.

### Delivery

- [x] Migration, guide topics, docs, unit and integration tests, browser check. Migration 0101 applied locally; full unit suite, lint, types, db:check and the attendance, reminder, leave and payroll database suites pass, except the three device-approval tests that already failed before this work.

## Waiting for a decision

- [x] **Office network rule for clock-out.** Deferred by the product owner on 2026-12-12: no office IP addresses yet; they will be added later in the security settings. Until then clock-in and clock-out work from any network. **Superseded on 2026-12-15:** the office network rule is in the security settings, and when it is on the clock button is disabled off the office network with a warning (`docs/attendance/attendance-security.md`).
- [x] **Configurable overtime premium for fixed salaries.** Added on 2026-12-12 as `fixedOvertimePercent` on the fixed-salary tab of the payroll rates page, default 100%. Verified by rates and fixed-month unit tests.

## Known limits

- Migration 0099's backfill classified sessions that were open at deploy with the first-round rules. Scheduled night shifts open at that moment are not reclassified.

## Fourth round (2026-12-12)

- [x] Allowance default changed to 15 minutes (migration 0102 also moves untouched 30-minute rows).
- [x] Overtime percentage setting, default 100%.
- [x] Guide link moved to its own sidebar entry at the bottom, directly above the administration menu (it was briefly inside that menu).
- [x] Guide payroll topic explains hourly bands, fixed salary and proration, rest-day bonus, overtime, GPS, manual bonuses and the month total.
- [x] Overtime no longer counted as rest-day pay in the band breakdown; the bonus column label now reads "დასვენების დღე და ზეგანაკვეთური". **Superseded on 2026-12-15 (decision 19 of [the overtime task list](overtime-refactor-tasks.md)):** automatic extras left every total, so that column note was removed.

## Sample data written to the local database on 2026-12-12 (browser walkthrough)

- Unblocked "test": the 11 December after-hours session now ends at 23:30, audited with the default note.
- Early leave for "test" on 14 December, created by script as pending (note "Claude-ის სატესტო მოთხოვნა"), approved in the UI with the time changed to 16:30.
- Unpaid leave for გიორგი თაქთაქიშვილი on 21 and 22 December, created the same way, approved in the UI.
- Approved the fixed-overtime item of გიორგი თაქთაქიშვილი on 8 December (60.19 GEL). **Changed on 2026-12-15:** that approval no longer counts; on 2026-12-15 the same overtime was converted into a 60 GEL manual bonus during the browser check of decision 19.

## Follow-up found during the walkthrough

- [x] Built on 2026-12-12: always prorate from the agreement start, a `salary_start_check` item for HR (migration 0103), and the first salary defaulting to the employment start. A fixed salary whose agreement starts mid-month (გიორგი: 8 December) is paid in full while nothing else forces proration; any unpaid leave switches the month to working-day proration, which also drops the days before the agreement started (3 500 GEL became 2 462.96 GEL rather than about 3 240.74 GEL). Decide whether a mid-month agreement start should always prorate.
- Moved გიორგი თაქთაქიშვილი's fixed salary (3 500 GEL) to start on 30 November 2026, his employment start, as a new salary version in the salary editor. December became 3 240.74 GEL (only the two unpaid-leave days removed) and the salary start check cleared.

## Test fixes (2026-12-12)

- Device approval tests: the fixture device now stores a request IP, and HR is expected not to see IPs (the "restrict ip visibility" rule).
- Role consolidation test: expectations follow the role-restricted management rule and the current sales manager role.
- Teams test cleanup cascades, because jobs now reference teams.
- Announcements test expects the list body added with announcement edits.
- Live payroll Excel tests get a 15-second limit like the PDF test.
- Database suites run with a 60-second setup-hook limit when any `RUN_*_DB_TESTS` flag is on (`vitest.config.ts`), because creating and dropping their own databases in parallel exceeded the 10-second default.

## Sample data removed (2026-12-12)

- Deleted on request: the two sample leave requests (early leave for "test", unpaid leave for გიორგი თაქთაქიშვილი) with their history entries and notifications, and the sample approval of his 8 December overtime. The overtime item is pending again; his December salary is 3 500 GEL. The unblock of "test" and his salary start on 30 November were real decisions and stay.
