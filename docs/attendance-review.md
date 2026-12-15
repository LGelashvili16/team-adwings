# Attendance sessions and manager review

Attendance measures actual check-in to check-out intervals. The company schedule is a reference for deviations, never an automatic timer start or stop. All displays use the timezone retained on the session, normally `Asia/Tbilisi`.

Employees inherit company hours unless assigned an individual recurring working week at account creation.
Individual assignments define working days and hours in the company timezone; the attendance snapshot
retains the resolved expectations so subsequent schedule changes cannot rewrite past or open sessions.

## Workday ownership

- A session belongs to the company-local date on which it starts, including all time after midnight.
- Midnight does not create a checkout, reset the counter, or mark attendance as missing.
- A new check-in requires the previous session to be closed. It belongs to the new check-in date, even before 10:00.
- Several sessions on one date are summed without counting gaps. The dashboard continues showing the entire starting day's total during overnight work.
- Check-in requires a configured employee schedule. On a configured nonworking day, the employee can start after confirming in the shared dialog. The server checks the confirmed company-local date against the current effective employee workday. Unconfigured schedules remain blocked. Existing sessions can continue into a day off; planned overnight schedules remain outside the current schedule model.

## Automatic checkout

- Every self-service or HR-assisted clock-in stores its automatic checkout at that moment: `schedule_cutoff_at` with `cutoff_kind` `evening` or `after_hours`. Three settings control it, edited by users with `attendance.configure` in the `ავტომატური სამუშაოს დასრულება` card on the `/manage/schedule` attendance rules tab: the allowance after a scheduled end (`checkout_allowance_minutes`, 15 by default, 0 to 240, migration `0101_attendance_leave_overtime.sql`), the evening time for days without scheduled hours (19:00 by default, 12:00 to 23:59) and the morning time (10:00 by default, 06:00 to 14:00). Saving rejects stale revisions and writes an `attendance.limit_changed` audit entry with before and after values. Salary kind plays no part. The cutoff is copied at clock-in, so later setting or schedule changes never rewrite open or past sessions. Manually recorded sessions have no cutoff.
- **Evening cutoff.** On a scheduled day it is the scheduled end plus the allowance, so a forgotten clock-out pays at most the allowance; on a day without scheduled hours it is the evening time, in the session's timezone. An approved early leave inside the shift replaces the scheduled end (see below). A session that starts before the scheduled end (on a day without scheduled hours, before the evening time) closes at it: the server records the cutoff as the clock-out (`schedule_closed_at`, also the original clock-out), does not set `auto_closed_at`, does not block, and notifies only the employee. The session shows **საღამოს ავტომატურად დასრულდა** and is marked needs check, because the employee forgot to clock out and the real departure is unknown; payroll treats it like any other automatic close (see below). An employee who is still working clocks in again.
- **After-hours cutoff.** A session that starts at or after the scheduled end (on a day without scheduled hours, at or after the evening time) closes at the morning time on the next day. The allowance only covers a session already running when the shift ends: since 2026-12-15 a clock-out at 19:10 and a new clock-in at 19:13 on a 19:00 schedule starts an after-hours session, instead of one the evening cutoff closed at 19:15, two minutes later. A session that starts from 00:00 up to 05:00 local time closes at the morning time on the same day; 05:00 is the fixed constant `AFTER_HOURS_EARLY_MORNING_END`, not a setting. A session that starts inside the day's scheduled hours is never after-hours, so a shift scheduled to start in that window is an evening-kind session. Closing at it sets `auto_closed_at`, returns the session to pending review, leaves the original clock-out null and, in the same SQL statement, inserts an `attendance_clock_block` row. The employee, company HR and the assigned reviewers are notified; reviewer notices link to the employee's attendance page. Accounts that may unblock others (`attendance.correct.all`: HR, administrators and owners by default) are never blocked, because nobody can lift their own block and a sole owner would stay blocked; their session still closes for review by someone else, and the notices and warning say so. Malformed permission overrides fail closed, so such an account is blocked.
- The employee gets a warning 15 minutes before either cutoff; the after-hours warning says that clock-in will be blocked. A manual clock-out after the cutoff instant is refused while the task closes the session, so the task stays the only writer of the block. A clock-out at the cutoff instant itself is accepted, because it ends the session at the same time. Migration `0099_attendance_auto_checkout.sql` adds the columns, the block table and backfills open sessions with the default times; `0100_drop_fixed_salary_checkout_grace.sql` removes the former fixed-salary allowance.

| Schedule and clock-in               | Automatic checkout | Review and block      |
| ----------------------------------- | ------------------ | --------------------- |
| 10:00 to 18:00, clock-in 10:00      | 18:15 the same day | Needs check, no block |
| 12:00 to 20:00, clock-in 12:00      | 20:15 the same day | Needs check, no block |
| 10:00 to 18:00, clock-in 18:10      | 18:15 the same day | Needs check, no block |
| 10:00 to 18:00, early leave 16:00   | 16:15 the same day | Needs check, no block |
| Day off, clock-in 11:00             | 19:00 the same day | Needs check, no block |
| 10:00 to 18:00, clock-in 19:30      | 10:00 the next day | Review and block      |
| Any schedule, clock-in 01:00        | 10:00 the same day | Review and block      |
| Clock-in 20:00, own clock-out 09:50 | Not reached        | Needs check, no block |
| 00:00 to 08:00, clock-in 00:10      | 08:15 the same day | Needs check, no block |
| HR account, clock-in 19:30          | 10:00 the next day | Review, no block      |

- **Needs check.** A closed session that is still pending shows **განრიგის გარეთ, გადასამოწმებელია** when it is after hours, was closed at the evening cutoff, is on a day without scheduled hours, or has more than 15 minutes (`OUTSIDE_SCHEDULE_CHECK_MINUTES`) outside the schedule. Time before the start counts only beyond the session's early-start grace, as for the outside-schedule label; time after the end counts in full. Staying until 18:15 on an 18:00 schedule is not flagged, 18:16 is. `sessionNeedsCheck` and the directory SQL filter implement the same rule. The directory filter `attendance=needs-check` (**გადასამოწმებელი**) lists employees with such a session on the selected date. Clocking out before the morning cutoff never blocks: a session that started at 20:00 and ended at 09:50 is flagged this way and found through this filter.

## Blocked clock-in

- While an employee has an active block (`lifted_at` null), both self-service and HR-assisted clock-in are refused. The employee sees a disabled start button and a destructive alert **სამუშაოს დაწყება დაბლოკილია. მიმართეთ HR-ს.** with the blocking session's start and automatic end. A partial unique index allows one active block per employee, and each session can cause at most one block.
- The directory filter `attendance=blocked` (**დაბლოკილი შესვლა**) lists every blocked employee regardless of the selected date. The red **დაბლოკილი** badge links to that employee's attendance page.
- On `/manage/attendance/$userId` the alert offers **საათების გადამოწმება და განბლოკვა**. Unblocking requires company-wide attendance access and `attendance.correct.all` (HR, administrators and owners) and is never allowed on one's own record. HR enters the real end, between the session start and the automatic end, and optionally a reason of 5 to 500 characters; an empty reason stores a default note that says whether the time was corrected. One transaction locks the employee, session and block, corrects the end when it changed (`attendance.corrected` audit), lifts the block (`attendance.clock_unblocked` audit on the session), and notifies the employee. The session stays pending in attendance review, and its payroll day stays **გადასამოწმებელია** until a payroll reviewer decides it. Hours worked while blocked can be recorded manually afterwards.

## Night clock-out lock

Decided on 2026-12-15 (task C of `docs/overtime-refactor-tasks.md`). An employee who ends their own after-hours session between local midnight and its morning cutoff cannot clock in again for three hours (`NIGHT_CLOCK_OUT_LOCK_HOURS`).

- **When it starts.** `nightLockWindowStart` opens the window at 00:00 of the local date the session would close automatically, so it covers a clock-out after midnight and the morning loophole: a previous evening's session ended by the employee before 10:00. Before midnight an employee may end and start after-hours sessions freely. Evening-kind sessions, including shifts scheduled to start between 00:00 and 05:00, never lock. A clock-out by HR for the employee does not lock, and accounts with `attendance.correct.all` (HR, administrators and owners) are exempt, as with the block; the exemption is checked from the stored account inside the clock-out transaction.
- **Storage.** The clock-out writes an `attendance_night_lock` row (migration `0106_attendance_night_lock.sql`) in its own transaction with `clocked_out_at`, `ends_at` three hours later and a unique session id. It is not an `attendance_clock_block` row: the lock ends by itself at `ends_at`, while a block waits for HR. Rows are never deleted.
- **Enforcement.** Clock-in reads the active lock (`lifted_at` null and `ends_at` after now) after locking the employee row, so a clock-in racing the clock-out that creates the lock waits and is refused. A self-service punch takes that exclusive employee lock as its first step (`lockOwnEmployeeForPunch`), before the clock authorization share-locks the same row and locks the browser's device row. Before 2026-12-15 two punches of the same employee sent together (a clock-in and a clock-out, or two clock-ins) could deadlock on that upgrade, and PostgreSQL aborted one with an error; now the second simply waits. Self-service clock-in gets **სამუშაო ღამით დაასრულეთ, ამიტომ ხელახლა დაწყება შესაძლებელია HH:MM-დან.**, and an HR-assisted clock-in is refused too, with a hint to lift the lock first.
- **Clock card.** The start button is disabled with a warning naming the end time, and the attendance query refetches one second after `ends_at`, so the button comes back without a reload. The after-hours notice on an open session adds that finishing after 00:00 locks for three hours. The finish confirmation shows **თუ ახლა დაასრულებთ, სამუშაოს ხელახლა დაწყებას 3 საათის განმავლობაში ვერ შეძლებთ (HH:MM-მდე).** only once the window is open, from the overview's `openSession.nightLockFrom` and the monotonic time since the server sample; the server still decides at clock-out.
- **Early lift.** On `/manage/attendance/$userId` a warning shows the lock and its end. Company-wide correctors with `attendance.correct.all` see **შეზღუდვის მოხსნა**, never on their own record, with an optional reason (an empty one stores a default note). One transaction locks the employee, session and lock row, lifts it, writes an `attendance.night_lock_lifted` audit on the session and notifies the employee.

## Labels and time calculations

Early start and late start compare the day's first arrival to scheduled start. Early finish compares its final departure to scheduled end. The manager list suppresses arrival/departure flags on intermediate sessions so returning after a gap is not another late arrival. Two start grace thresholds apply to scheduled days. Users with `attendance.configure` edit them in the `დაგვიანება და ადრე მოსვლა` card on the `/manage/schedule` attendance rules tab (whole minutes, 0 to 60, where 0 disables the grace). While no setting is saved, the defaults are 15 minutes late and 5 minutes early. Saving rejects stale revisions and writes an `attendance.start_grace_changed` audit entry with before and after values. Every new session copies the current values at check-in (`late_start_grace_minutes`, `early_start_grace_minutes`, migration `0080_attendance_start_grace`), so a later change never rewrites past labels or outside-schedule time. Sessions created before the setting existed carry the defaults. With the defaults:

- Late start: an arrival up to 15 minutes after the scheduled start is not late. Exactly 15:00 is still within grace. From 15 minutes and 1 second on, the badge shows the full delay measured from the scheduled start, because that is the real delay. Measuring from the end of the grace would show a 16-minute delay as 1 minute and understate repeated lateness.
- Early start: an arrival up to 5 minutes before the scheduled start is neither an early start nor outside-schedule time. An earlier arrival counts in full from the actual check-in.

The thresholds are labels only. Recorded time, timesheet hours and payroll hours always use the actual check-in and check-out. Days without scheduled hours have no grace: all their recorded time is outside the schedule. Per-session metrics (`sessionMetrics`) and the employee day summaries (`attendanceDays` SQL) both read the session's copied values; the day summary uses the values of the day's first scheduled session, so the dashboard, `/attendance`, `/manage/attendance/<userId>`, the record sheet's decision and overtime approval agree.

Outside-schedule time is the sum of actual recorded portions before scheduled start and after scheduled end. Gaps never count. It is a candidate for manager review, not automatically approved overtime. The one-hour break remains an allowance in the interface. No hypothetical break is subtracted, and attendance cannot establish productive working time by itself.

For a 10:00 to 19:00 schedule:

| Actual session                         | Recorded time      | Schedule deviations                                               |
| -------------------------------------- | ------------------ | ----------------------------------------------------------------- |
| 08:00 to 19:00                         | 11 hours           | Early start 2 hours, outside schedule 2 hours                     |
| 09:00 to 19:00                         | 10 hours           | Early start 1 hour, outside schedule 1 hour                       |
| 09:56 to 19:00                         | 9 hours 4 minutes  | None, within the 5-minute early-start grace                       |
| 10:15 to 19:00                         | 8 hours 45 minutes | None, within the 15-minute late-start grace                       |
| 10:16 to 19:00                         | 8 hours 44 minutes | Late start 16 minutes                                             |
| 11:00 to 19:00                         | 8 hours            | Late start 1 hour                                                 |
| 10:00 to 18:00                         | 8 hours            | Early finish 1 hour                                               |
| 10:00 to 21:00                         | 11 hours           | Outside schedule 2 hours                                          |
| November 4, 22:58 to November 5, 00:15 | 1 hour 17 minutes  | All time remains on November 4 and is outside its scheduled hours |

The duration badge uses the nine-hour daily attendance reference (eight hours of work plus the one-hour unpaused break allowance): yellow below nine recorded hours, green from nine through ten, orange above ten. Digits remain neutral. This display does not calculate overtime approval.

## Reviewer setup and permissions

The company attendance page is an account directory at `/manage/attendance`, including accounts without sessions. Search by name or employee code and sort by either column. `page`, `q` and `sort` search parameters drive server-side filtering, sorting and 20-account pagination using shared shadcn controls. Opening an account navigates to `/manage/attendance/<userId>`. Its validated `date` parameter selects the Monday-to-Sunday week containing that date, defaulting to the current company-local week. A single table shows all sessions in that complete week in descending check-in order, with the latest sessions first and weekly totals. Previous/next controls move by seven days and the current-week action returns to the company-local current week. Legacy `/manage/attendance?userId=...` links redirect to the detail route. Both server entry points independently recheck company-wide or assigned-employee read permissions.

HR managers, administrators, and owners can view all employees through the `/manage/attendance` directory and its employee detail tabs for attendance and monthly hours without reviewer assignments. This separate `attendance.read.all` grant covers reads only. HR and owners additionally receive `attendance.correct.all`, permitting company-wide time corrections without assignments. Administrators need an explicit correction grant. Approval continues to require an assignment.

1. Give the reviewer an existing role with `attendance.read.team` and `attendance.review.team`, such as HR manager.
2. An account with `attendance.configure` assigns that reviewer to the relevant employee in `/manage/schedule`.
3. The reviewer opens `/manage/attendance`, selects an assigned employee, and uses that employee's attendance tab for session history, pending reviews, corrections and overdue-session warnings.

Direct employee-to-reviewer assignments provide scope. Teams and team memberships are outside current product scope. Roles, assignments and access state are rechecked from persistence on every protected server operation. Owner status does not bypass approval assignments. Company-wide corrections use a separate explicit permission. No account can review or correct itself. Assignments can be revoked, including assignments to inactive reviewers. Configuration lists are bounded at 500 entries and display a truncation notice if needed. Company-wide read access does not grant review or correction permissions. Hours-only readers receive no raw attendance sessions.

## Approval and corrections

Personal `/timesheets` keeps daily aggregates and marks days containing correction audits. Each day offers a read-only session sheet, showing all clock-in/out intervals separately, newest first. Corrected sessions carry their own badge and show original values beneath changed timestamps, including seconds. The sheet retains overnight dates, uses validated `day` and `sessionPage` URL state, and loads 20 sessions per page through an authenticated self-service endpoint. The subject employee is derived from the current account, never from a supplied employee identifier. Opening or paging the sheet does not refetch daily totals. Existing notification SSE updates refresh open session details and totals.

Only a pending, closed session can be approved or rejected. The reviewer's შენიშვნა is optional (up to 500 characters); migration `0092_attendance_review_note_optional.sql` lets approve and reject audit entries keep an empty reason, while configuration audits still need one. Confirming the attendance interval and approving its outside-schedule time are separate decisions. The overtime checkbox defaults off. Approval covers all outside-schedule seconds for that session as defined above, so an arrival within the early-start grace adds no overtime; partial overtime approval is not implemented.

An authorized assigned reviewer, or a company-wide reader with `attendance.correct.all`, can correct start/end times, including resolving a forgotten checkout. The correction editor and the approve/reject decision share the right-side shadcn **დასწრების ჩანაწერი** Sheet, opened from the session table's **რედაქტირება** action or a calendar day card's actions menu. It shows a correction Card to correctors, a decision Card to reviewers and a history Card. Rejecting excludes the session from payroll, which a correction cannot express, so the decision stays a separate save. The overtime checkbox appears only when the session has time outside the schedule and shows that duration. It uses the Georgian shadcn Calendar and separate time inputs in the retained timezone. The header remains fixed and the body scrolls; redundant summaries and explanatory paragraphs are omitted. It accepts minute-precision edits, preserving seconds on unchanged fields. It rejects future end times, reversed intervals, invalid local times and overlaps with another session. The starting work date and schedule snapshot remain fixed; transferring a session to a different starting date requires a separate workflow.

A correction reason is optional. Every correction returns the record to pending, clearing prior overtime approval. Corrections to approved records are deliberate reviewed operations, not silent edits to locked data. The original server punches remain retained, including a null original checkout if no checkout occurred. The employee sees a corrected badge in the daily summary and a read-only correction history on `/attendance`. The server scopes that history to the authenticated employee, with 20 changes per page, newest first. Each entry shows both check-in and checkout before and after the edit with seconds, editor, reason and change timestamp. Times are formatted in the retained timezone without displaying its name. Repeated edits remain separate entries, including changes back to the original values. The SSE notification includes before/after times and refreshes open attendance and correction history queries, including on reconnect. Managers can inspect the latest 20 review/correction audit entries in the sheet's history Card. Complete audit entries retain before/after values in persistence.

Employee-row locks serialize clock actions and corrections. Record revisions reject stale decisions. Assignment locks prevent revocation from racing a review. Audit records commit in the same transaction as the decision or correction; failure to write the audit rolls back the change.

## Long sessions

Each session also captures a long-session threshold (`max_open_hours`, 14 hours by default). Reaching it while the session is still open notifies the employee and reviewers and asks for review; it never closes the session. Only the evening and after-hours cutoffs above close sessions automatically, so the threshold is no longer edited in the settings. Automatic checkout leaves the original checkout null and marks the effective end as provisional.

Warning and summary data refresh from the server every minute while the timer remains live. Background refresh and ordinary navigation do not emit success toasts. Explicit actions use Georgian success/error toasts and pending spinners.

## Validation

`pnpm test` exercises display rules, forms, manager UI and existing authorization tests. `$env:RUN_ATTENDANCE_DB_TESTS='1'; pnpm exec vitest run src/features/attendance/server/attendance.integration.test.ts` runs the workflow suite in an isolated temporary local PostgreSQL database. It never fabricates punches in the application database.

Migration `0007_attendance_review.sql` adds review state, original-punch retention, revision counters, warning snapshots, reviewer assignments, settings and audit history. Existing punches are backfilled into the original-punch columns before corrections are used.

## Employee attendance day view

`/manage/attendance/$userId` shows a complete Monday-to-Sunday week in one table. Validated `date` URL state chooses the containing week; existing dated links remain valid. The weekly UI explicitly requests a validated week period; existing internal day reads remain supported. The service resolves today in the configured company timezone and computes the inclusive week bounds in the same transaction as the scoped read. Repository queries filter the employee and retained work-date range in SQL. Overnight sessions remain on their clock-in work date; their historical timezone is preserved.

The shared day picker provides previous day, next day and today controls with a Georgian calendar. Future dates are disabled in the picker. Date changes preserve focus, show local loading rows, and retain the selected date when switching to monthly hours. A single table and compact session count and duration replace repeated day cards. An empty day means no records, without inferring absence. Monthly timesheet filters remain independent URL state. Review and correction actions retain their existing authorization checks.

## Confirmed work on nonworking days

Migration `0018_nonworking_day_attendance` permits an empty retained expected interval, with equal expected endpoints captured from the server at check-in. This represents no scheduled hours rather than an invented shift. The actual interval remains unchanged. All recorded time is outside schedule, with no late-arrival, early-start or early-departure deviation and no automatic approval. Reviewer and correction scope stays unchanged. Day summaries and per-session calculations share these semantics. The management table labels these intervals as nonworking days in Georgian.

The employee clock shows a nonworking-day badge near the start action. Canceling the confirmation makes no request. Confirmation includes the work date, preserves the operation key across lost responses, prevents repeat submission and dismissal while pending, and uses existing Georgian outcome toasts.

## GPS zone time on attendance

The employee attendance page (`/manage/attendance/$userId`) shows GPS zone visits beside clock-in sessions as read-only time. Approving, adjusting or voiding GPS time is a payroll decision, so it is not edited here. For users who may decide GPS pay (`payroll.gps.review`), the chip's popover ends with **ხელფასში გადამოწმება**, which opens that employee's payroll sheet on the visit day. The link is hidden on the user's own record. Clock-in sessions keep their own **რედაქტირება** correction.

## Early leave

An approved `early_leave` request (one date and a company-local `leave_time`) keeps the day a working day; attendance does not read it as an absence. Approval runs `applyApprovedEarlyLeave` in the same transaction: every undecided session of that employee on that work date whose schedule contains the time gets that instant as `expected_end_at` (revision bumped), and an open evening-kind session's cutoff moves to the time plus the allowance when that is still ahead of the server clock and earlier than the stored cutoff. A cutoff already passed never moves back. A clock-in later that day reads the approved time as its scheduled end. Leaving at the approved time is therefore not an early finish, and a clock-out more than 15 minutes later is marked needs check.

## Payroll effect

Payroll does not use attendance's outside-schedule approval. Hourly pay prices all recorded time in its day-part bands. An hourly day with a session that attendance marks as needs check (`attendance_needs_check`) or that closed automatically (`incomplete_attendance`) is held for payroll review; an item marked **გადასამოწმებელია** still counts in the live total until a payroll reviewer voids or corrects it. Only a rejected attendance session is left out. Fixed salaries propose rest-day bonuses and overtime as items that count only after approval (see `docs/payroll.md`).
