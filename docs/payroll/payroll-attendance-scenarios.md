# Attendance-Based Payroll & GPS Attendance Scenarios

Concise real-world reference covering every implemented scenario for fixed monthly salaries, hourly pay bands, GPS job visits, and HR/admin review. All examples assume company timezone `Asia/Tbilisi` and GEL currency.

## 1. Fixed Monthly Salary

### 1.1 Normal scheduled month vs. missing attendance
- **Setup:** Giorgi earns `2,200 GEL/month`, scheduled Mon-Fri (`22` working days in the month), confirmed full-month employment.
- **Worked all scheduled days (or covered by approved vacation/sick leave/day off):** Clean and payout-ready (`2,200.00 GEL`).
- **Missed a past scheduled day with no punch and no approved leave:** The system creates a `missing_scheduled_day` review item with `0.00 GEL` deduction (never auto-deducts). Salary payout is blocked until HR/Admin adds attendance or marks the item resolved with a reason in `/manage/payroll/review`.
- **Open or auto-closed (18h) session on a scheduled day:** Flagged as `incomplete_attendance` and held for HR/Admin review.

### 1.2 Rest-day clock-in switch (independent of bonus switch)
- **Default for all employees:** `Rest-day clock-in = ON`, `Auto rest-day bonus = OFF`. Controlled by HR, Admin, and Owner on `/manage/employees/$employeeId` or `/manage/payroll/$userId` (never self-editable).
- **Switch ON:** Employee can clock in on a rest day after confirming the day-off dialog.
- **Switch OFF:** Self clock-in on a rest day is blocked on the server with a Georgian message. Already-open sessions from a previous day can still clock out, and HR/Admin can still assist or correct attendance.

### 1.3 Automatic rest-day bonus (effective-dated, Option 1A)
- **Switch OFF:** Working on a rest day records attendance only (`0.00 GEL` automatic bonus).
- **Switch ON (effective `2026-11-20`):** Rest days before `2026-11-20` generate no bonus. On Saturday `2026-11-21` (worked `10:00 - 18:00`, or split into `10:00 - 14:00` + `15:00 - 19:00`):
  - One bonus per rest date: `(2,200 / 22) * 1.30 = 130.00 GEL`.
  - Automatic note: `დასვენების დღეს მუშაობის ბონუსი (2026-11-21)`.
  - Flows into the `adjustments` (bonus/premium) payout stage alongside manual adjustments without overwriting them.
- **Short rest-day shift (< 4 hours, e.g., `10:00 - 12:00`):** Still calculates full `130.00 GEL` (Option 1A) AND flags `short_rest_day_session`. Payout of the `adjustments` stage is blocked until HR/Admin approves `130.00 GEL`, overrides to another amount (for example `95.00 GEL`), or voids it with a required reason.
- **Partial month, mid-month rate change, or unknown schedule history:** Flagged `divisor_needs_review` for HR/Admin confirmation before payout.

---

## 2. Hourly Salary (Time Bands & Rest Days)

Non-stacking priority per time slice: `Rest day (1.30x)` -> `Night 00:00-10:00 (1.30x)` -> `Evening 21:00-00:00 (1.10x)` -> `Daytime 10:00-21:00 (1.00x)`. Exact elapsed seconds are priced in integer tetri with half-up rounding.

### 2.1 Scheduled daytime + up to 2 extra hours
- **Setup:** Dato earns `20 GEL/hour`, scheduled `10:00 - 19:00` (9h).
- **Works `10:00 - 21:00` (11h):** Within `9h + 2h = 11h` daytime allowance -> `11 * 20 * 1.00 = 220.00 GEL`, payout-ready.

### 2.2 Excess daytime hours (> scheduled + 2h)
- **Setup:** Dato scheduled `10:00 - 18:00` (8h -> allowance is `10h`), works `10:00 - 21:00` (11h).
- **Result:** All 11h calculate at `1.00x` (`220.00 GEL`), AND the 11th hour triggers `excess_daytime_hours` so HR/Admin reviews (approve as `220.00 GEL` or override) before payout.

### 2.3 Evening, night, overnight, and month rollover
- **Works `20:00` (Nov 18) to `01:00` (Nov 19), both scheduled days:**
  - `20:00 - 21:00` (1h daytime): `20.00 GEL`
  - `21:00 - 00:00` (3h evening `+10%`): `3 * 20 * 1.10 = 66.00 GEL`
  - `00:00 - 01:00` (1h night `+30%`): `1 * 20 * 1.30 = 26.00 GEL`
  - **Total = `112.00 GEL`** (apportioned cleanly by local calendar date; shifts crossing `Nov 30 -> Dec 1` split across November and December automatically).

### 2.4 Rest-day hourly work (no stacking)
- **Works Saturday (rest day) `00:00 - 02:00` (2h):** Single `+30%` multiplier applies (`2 * 20 * 1.30 = 52.00 GEL`), never stacked with night `+30%`.

### 2.5 Split-schedule installments
- On a two-payment schedule, first installment (`1/2`) uses days `1 - 15` calculated hourly pay, and final salary (`2/2`) uses full-month cumulative calculated hourly pay minus the recorded first installment.

### 2.6 Mid-month Fixed <-> Hourly transitions
- **Formula for fixed portion:** `(monthlySalary / scheduledWorkingDaysInMonth) * fixedPartScheduledWorkingDays` (exact integer tetri with half-up rounding), added to the exact hourly + GPS earnings from the hourly portion of the month.
- **Example (December 2026, `23` weekdays, `2,300 GEL/month` fixed, `20 GEL/hour`):**
  - **Fixed -> Hourly on Dec 9:** Dec 1-8 has `6` scheduled working days -> `(2,300 / 23) * 6 = 600.00 GEL` fixed + hourly earnings from Dec 9-31. First-half (`1/2`) pays the fixed working days inside Dec 1-15 (`600.00 GEL`) plus hourly earnings in Dec 9-15; final (`2/2`) pays the exact remainder.
  - **Hourly -> Fixed on Dec 9:** Dec 1-8 hourly earnings + Dec 9-31 (`17` scheduled working days) -> `(2,300 / 23) * 17 = 1,700.00 GEL`. First-half (`1/2`) pays hourly earnings in Dec 1-8 plus the `5` fixed working days inside Dec 9-15 (`500.00 GEL`); final (`2/2`) pays the remaining `1,200.00 GEL`.
- **Safety:** Payout-ready automatically when schedule history is complete and attendance is clean (while showing the exact split breakdown in Monthly Payroll and `/manage/payroll/review` and allowing manual override). If schedule history has gaps or attendance has a review flag (for example a missing scheduled day during the fixed part), payout blocks for confirmation or HR/Admin review.

---

## 3. GPS Job Presence and the Separate GPS Counter

Since 2026-12-10 GPS is an independent counter. It never clocks crews in or out. Its amounts join salary only after a reviewer with `payroll.gps.review` approves them, and approval replaces overlapping clock-in time instead of adding to it. Active mapped jobs (`pending`, `en_route`, `on_site`) with coordinates, an enabled tracker, and assigned crew are evaluated every minute by the server-side `gps:geofence-presence` task outside the TCP receiver's acknowledgment path. A job and tracker pair with an open visit stays evaluated after the job is completed or rejected, or the tracker is unassigned or disabled, until that visit closes.

### 3.1 Anti-drift dwell & tracker sleep mode
- **Drive-by (< 3 min inside):** Ignored; returns to `outside`.
- **Brief GPS jitter (< 5 min outside while inside):** Ignored; stays `inside`.
- **Tracker enters sleep mode while parked at the job:** Silence never triggers an exit. Even if the tracker sent only 1 valid inside fix at `11:00`, slept for 2 hours, and woke up outside at `13:00` (confirmed outside at `13:05`), the system detects the full `11:00 - 13:00` (`2h 00m`) visit.
- **Job completed while the crew is still inside:** The visit keeps counting until the confirmed exit. Entry `09:00`, job completed at `14:30`, crew leaves at `15:00`: the visit is `09:00 - 15:00` (`6h 00m`). Returning to the completed job's zone afterwards opens no new visit.
- **Silent tracker (dead battery, switched off, lost connection):** A sleeping tracker still sends heartbeats, which update `gps_device.last_contact_at`. When neither a fix nor a heartbeat has arrived for `2h` (`GPS_SILENT_TRACKER_CLOSE_SECONDS`), the open visit closes at the start of an exit already under way, otherwise at the later of the last inside fix and the last contact. It is stored as `uncertain` with no exit fix and a Georgian note, so the GPS item waits for review flagged `gps_uncertain_visit`. Last contact `12:10`, entry `09:00`: the visit closes at `14:10` as `09:00 - 12:10`. If the tracker returns inside an active job's zone, its next fixes open a new visit.
- **Return visits to an unfinished job:** Every stay in the zone is its own visit and its own GPS item, the same day or a later one. The crew is snapshotted at each entry, so assignment changes apply from the next visit. The allowance goes once per job per day to the first visit closed by a confirmed exit; visits closed by the silent-tracker fallback get none.
- **Tracker left on site overnight:** GPS follows the tracker, not the crew, so the visit keeps running (for example `18:00 - 07:00`, `13h`). A visit longer than the GPS long visit review limit (default `12h`, editable under review limits on `/manage/payroll/rates`) is flagged `gps_long_visit`. The flag never changes the recorded seconds or the amount; the reviewer adjusts it.

### 3.2 GPS bands, rest day & `+20 minutes` once per job per day
Default GPS rules: daytime `10:00 - 21:00` at `1.00x`, evening `21:00 - 00:00` at `1.10x`, night `00:00 - 10:00` at `1.30x`, rest day `1.30x`, allowance `20m`. All are editable in the GPS card on `/manage/payroll/rates`.
- **Job A (`11:00 - 13:00` confirmed visit), crew = Dato (`20 GEL/h`), Luka (`15 GEL/h`), Nino (fixed monthly):**
  - Dato: `2h * 20 * 1.00 + 20m * 20 * 1.00 = 46.67 GEL` (waiting for approval).
  - Luka: `(2h + 20m) * 15 * 1.00 = 35.00 GEL` (waiting for approval).
  - Nino: visit recorded, no GPS amount (fixed salary).
- **Evening visit `20:00 - 22:00`:** `1h` daytime + `1h` evening at `1.10x`; the `20m` allowance is priced at the exit minute's band (evening, `1.10x`): `20 + 22 + 7.33 = 49.33 GEL` for Dato.
- **Rest-day visit:** the whole interval and the allowance use the GPS rest-day percentage (`1.30x`).
- **Crew returns to the same Job A later the same day for `1h 00m`:** Counted again, without a second `+20m`. Visiting a *different* Job B the same day grants `+20m` for Job B.

### 3.3 Approval replaces overlapping clock-in time
- If Luka clocked in `10:00 - 19:00` (9h at 15 GEL) and the crew was in Job A's zone `11:00 - 13:00`:
  - Before approval: salary is `9h = 135.00 GEL`. The GPS item waits with `2h 20m = 35.00 GEL`, shown muted with a waiting count. It never blocks the row or the month.
  - After approval: clock-in pays `7h = 105.00 GEL` (the `2h` inside the zone are replaced) and GPS pays `35.00 GEL`, so salary is `140.00 GEL`. No second is paid twice.
  - Adjusted to `30.00 GEL`: salary is `105.00 + 30.00 = 135.00 GEL`; the same `2h` stay replaced.
  - Voided: clock-in pays the full `9h` again.
- **GPS after clock-out:** Dato clocked in `10:00 - 19:00` and visits Job B `20:00 - 22:00`. Approval adds the GPS amount; no clock-in time is replaced.
- **No clock-in that day:** an approved GPS item is added in full.
- **Clock-in corrected after approval:** the GPS item's source hash includes the overlapping sessions, so the approval becomes stale, the item waits again and clock-in time is restored until a reviewer approves it again.
- Only users with `payroll.gps.review` (HR, administrators and owners) can approve, adjust (`ხელით კორექტირება`) or void a GPS item, always with an audit entry and never for themselves.

### 3.4 Overlapping active jobs on one tracker
- If one tracker simultaneously enters two active jobs with overlapping geofences, the overlapping visit is marked `uncertain` with a note and flagged on its GPS item.

### 3.5 Employee view
- Employees see approved GPS hours and amounts on `/payroll` as part of their salary. Waiting or voided GPS items and visit details (job locations) stay hidden.

---

## 4. Review by Exception, Overrides & Audit Trail

- **Clean items:** Immediately `ready` for payout in Monthly Payroll, while still inspectable and overridable by HR/Admin before payment publication.
- **Flagged items:** Block only the affected payout stage (`adjustments` for rest-day bonuses; `salary` / `first` for missing scheduled days or hourly flags) until HR/Admin acts in `/manage/payroll/review`.
- **Stale override protection:** If HR overrides an item and someone later corrects the underlying attendance session or changes the salary term, the SHA-256 `sourceHash` mismatch automatically flags `stale_override` for re-review.
- **Security & immutability:** No user can edit their own rest-day switches or review their own payroll items. Already-published `payroll_payment` stages stay immutable; every decision requires a Georgian reason and keeps append-only versioned history.
