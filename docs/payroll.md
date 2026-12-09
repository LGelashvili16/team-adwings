# Payroll configuration and delivery

Employee compensation is authorized product scope. Payroll is run by the `accountant` role, labeled `ბუღალტერი`, together with HR and administrators. The app shows what employees have earned; salaries are paid outside the app.

Use the [implementation instructions and checked progress plan](payroll-implementation-plan.md) to continue delivery. It records completed work, independently verifiable next steps and remaining decisions.

## Live monthly salaries

Updated 2026-12-09. The app no longer records payouts. The payroll tabs are **თვის ხელფასები**, **ანაზღაურება**, **ბონუსები / პრემიები / ჯარიმები** and **წესები**.

- `/manage/payroll/monthly` shows each employee's salary for the selected month as it accrues: hourly employees show what they have earned so far from attendance, fixed employees show the month's fixed amount. The `თვე`, `1/2` (days 1-15) and `2/2` (day 16 to month end) tabs slice salary, bonuses, premiums and fines by date. The table shows salary, bonuses (manual lines plus the automatic rest-day bonus), premiums, fines and the total. Compensation is part of the final settlement and is not shown here. The month is chosen by name, without a day grid.
- The **დღის მონაკვეთები** switch replaces the salary column with the standard, evening, night, rest-day and GPS bands with hours and amounts. Rows open the employee's day-by-day sheet, where reviewers decide attendance-based proposals. `/manage/payroll/review` redirects here with the bands shown.
- The sheet prices every calendar day on its own, so a closed session that crosses local midnight shows as a card on each day it touches. Each of those cards carries a session strip: the whole session's start, end and length, a bar with that day's part solid and the other parts faint, and a link that moves focus to the card of the neighbouring part. The link is plain text when that card is filtered out or belongs to another month. Decisions stay per day.
- Status badges say what still needs attention: pending attendance reviews, an unconfirmed employment period, a missing salary, a base that cannot be calculated, or undated lines. A row with nothing to review shows **მიმდინარე** while the month is in progress and **მზადაა** afterwards. Past months are not closed automatically.
- A fixed salary for a partial month or with a mid-month rate change is prorated by scheduled working days, the same rule used for months that mix fixed and hourly pay. A full month at one rate keeps the agreed amount, and its first half is half the amount rounded down. A month that cannot be prorated, for example because the schedule has gaps or a term is not take-home, shows **ხელფასი ვერ გამოითვალა** instead of a partial figure.
- Attendance reviewers without `payroll.read.all` see the same table without manual bonuses, premiums and fines. Access requires `manage.access` and either `payroll.read.all` or `payroll.attendance.review`, checked on the route and again in the server function.
- `/manage/payroll/adjustments` lists bonuses, premiums, compensations and fines per employee and month. Every line has a date inside the earning month, and the date decides which half it belongs to. The form defaults a new line to today in the current month and to the first day otherwise. The server rejects new or edited undated lines. Undated lines saved before dates existed may stay unchanged; they count only in the whole-month view and are flagged with **თარიღის გარეშე** until someone dates them. The note is optional for every kind, fines included. The sheet groups lines into bonus, premium, compensation and fine sections, each with its own add button and subtotal, and shows the net effect on pay. A month without a record opens with no lines and cannot be saved empty; an existing draft can be saved with every line removed. A termination compensation is dated on the last working day. The former `?view=bonuses` and deductions URLs redirect here. No database migration was needed because lines are stored in the existing JSONB revision.

- An adjustment record that a payment recorded before payouts were retired already settled stays read-only. The sheet says so and the server refuses the edit.

## Employee live salary

`/payroll` shows every employee their own month under **გამომუშავებული ხელფასი**, between the current agreement and the payment archive. It is shown to all employees; there is no per-employee or company switch.

- The month-name picker stops at the current company-local month, and the `თვე`, `1/2` and `2/2` tabs slice the figures the same way as the management table. The choice is kept in the `liveMonth` and `livePeriod` URL parameters, apart from the archive's `month` filter.
- The card shows the total, then salary with worked time (and paid time for hourly pay), bonuses with the automatic rest-day bonus listed apart from bonuses HR added, premiums and fines. Below them come the day-part hours, every bonus, premium and fine line with its date and note, and a closed-by-default list of worked days with each day's bands and amounts.
- Everything is labelled **წინასწარი** with a short explanation that the amount may still change and is not a payment. It becomes **საბოლოო** only when the month has ended, nothing waits for review, the salary can be calculated, employment is confirmed and no line is undated. A yellow badge counts items waiting for review and an orange badge marks a missing or incalculable salary.
- `getMyLivePayroll` requires a signed-in active account and always reads the session's own employee record; the request accepts only the month and half, rejects any other field and refuses future months. The response omits review decisions, reviewer notes and GPS visit details. Compensation lines are part of a final settlement and are not shown here.

## Retired payout workflow

Until 2026-12-09 accountants recorded salary payments in stages with a payout schedule from `/manage/payroll/settings`, and could export the month to Excel and PDF. The payment preview and publish functions, the settings page, its server functions and the exports were removed. `/manage/payroll/settings` now redirects to **წესები**. PDFKit was removed with the PDF export.

Migration `0091_retire_payroll_payouts.sql` removes what nothing reads any more:
- the `payroll_policy` schedule history and `payroll_payment.policy_version`
- the legacy `payroll_deduction` and `payroll_deduction_version` review tables
- the `source_token`, `first_payment_minor`, `fine_stage` and `payment_dates` columns of `payroll_monthly_entry`

It drops without `CASCADE`, so an unexpected dependent object stops the migration. Deploying it deletes that data for good; take a backup first.

What stays:
- `payroll_payment` keeps every recorded payment. Employees who were paid through the app still see those payments in the archive on `/payroll`, which is hidden for everyone else. The payments also block backdating salary agreements into paid periods and editing already-paid lines.
- Monthly revisions keep their salary snapshot, base, totals, confirmed hours and base reason, because months finalized before payouts were retired still appear as statements in that archive, and the hours and reason are their audit evidence.

`payroll-payment.presentation.ts` holds the payment stage labels used by the archive.

## Georgian legal baseline

Checked 2026-11-24 against the [Tax Code](https://matsne.gov.ge/ka/document/view/1043717), [Funded Pension Law](https://matsne.gov.ge/ka/document/view/4280127), and [Labour Code](https://matsne.gov.ge/ka/document/view/1155567). Standard employment-income tax is 20%, subject to applicable exemptions. For pension participants, the standard employee and employer contributions are 2% each. The employer contribution is an additional company expense. Ordinary employment bonuses and premiums require employment-income classification; their names do not establish exemptions. Statutory calculations are handled externally.

Before activating statutory calculations, obtain accountant-reviewed examples for tax bases, pension eligibility/exemptions, sick pay, vacation pay, overtime, gross-up agreements, rounding, deductions and reporting dates. A fine must not automatically reduce taxable earnings. A missing attendance record is not proof of an unlawful absence or a lawful deduction.

## Deferred automation roadmap

These earlier stages are retained for reference and are not prerequisites for the simplified delivery. Add them only when explicitly requested.

1. Reconcile the retained monthly/hourly compensation terms with confirmed employment periods, joining/leaving and rehires for monthly drafts. Keep payroll payable-time classification separate from recorded timesheet totals; resolve open, provisional, pending and rejected attendance explicitly.
2. Build monthly drafts with daily calculation explanations. Detect potential absences only after expected work ends and after checking approved/pending leave, holidays, overnight attendance and employer/system exceptions. Warnings never deduct money without a separate authorized decision.
3. Add employee statutory profiles and exact gross-to-net calculations. Separate employee pension withholding, income tax, lawful other deductions and employer contributions. Record legal policy versions and actual calculation inputs on each statement. Revalidate deduction bases and aggregate limits against the calculated payroll before applying anything.
4. Add independent approval/publication permissions, no self-approval, immutable published statements and auditable subsequent adjustments. Consume approved award/deduction versions once and lock consumed decisions atomically. Retain both earning periods and actual payment/reporting dates. Tax/pension declaration and remittance integrations are separate workflows.
5. Reconcile a shadow payroll month against accountant calculations before operational use. Do not fabricate historical compensation or employment dates.

## Retained individual schedule history

Migration `0055_employee_schedule_history.sql` establishes one observed opening version for each existing employee, using the company-local migration date and their current individual schedule or explicit company inheritance. The source is `migration`, with no invented human editor or earlier effective date. For production rollout, pause schedule writes between the migration and release of the new writer so an older application cannot make unrecorded changes during that interval.

New account provisioning records an inherited or individual opening decision in the account transaction. Operator-only owner bootstrap is explicitly attributed as provisioning without a human actor. Schedule changes and removal of a custom week append versions in the same transaction as the existing current assignment, notifications and access audit. Employee row locks serialize version allocation; a failed history insert rolls the assignment back. Identical current-state saves do not create changes. Every same-day change is retained, and the highest version provides that date's reference. Already-started attendance sessions retain their own original expectation snapshots.

The private `getHistoricalEmployeeSchedule` service validates an employee UUID and inclusive date range of at most 366 days. One SQL snapshot resolves retained employee decisions against the company schedule effective on each date. It returns daily reference hours and distinguishes `unknown_history`, `unconfigured`, `scheduled` and `day_off`. Inheritance is a known decision; an absent earlier version is unknown. Missing company weekday rows and malformed retained individual weeks cannot become known days off. Callers must establish the actor's permissions and target-employee scope before this internal read, as with existing attendance/leave scheduling interfaces. It has no independently exposed HTTP or server-function endpoint.

This supplies schedule references for future calculations, without applying leave, holiday exceptions, absence decisions, payable-time classification or money calculations. Current attendance and vacation-allowance workflows continue to use their existing current-assignment behavior; this release does not recalculate historical leave charges.

## Confirmed employment periods

Employee profiles at `/manage/employees/$employeeId` now compose the `employees` feature's employment-period card. Readers need `manage.access` and `employees.manage`; mutations also need `employees.employment.manage`, granted to HR, administrators and owners by default. Accountants retain their separate payroll-configuration scope. Editing one's own periods is forbidden, including for owners. HR can confirm business dates for an administrator/accountant without receiving authority over that person's roles, account access or recovery codes.

Each confirmed period has inclusive company-local start/end dates; an empty end means ongoing employment. The period editor shows an end date only when correcting an already-ended period or when **წარსული პერიოდი** is switched on to add a historical period. Current employment is closed through **დასაქმების დასრულება**, which also stores the termination grounds (`end_type`) and can add a termination compensation for company-initiated endings. Separate non-overlapping periods support partial months and rehires. Planned dates are allowed and labeled. Creating an employee account requires the employment date (**დასაქმების თარიღი**), which creates an audited, open-ended employment period in the same transaction. Accounts created before 2026-12-09, when the date was optional, and the bootstrapped first owner may still have none. Their eligibility stays unknown until a manager adds the date on the employee profile or from payroll: the employee salary page and the **თვის ხელფასები** row offer the same start date form to managers with `employees.employment.manage`. Payroll does not calculate a salary while eligibility is unknown, because a monthly salary is prorated from the start date and attendance outside employment must not be priced. Activation does not set employment dates. Neither suspension nor the existing employee access status supplies an end date. Saving or voiding a period changes no access state and does not schedule a future account suspension.

The right-side sheet uses a native slide-in and shows date guidance in icon alerts. It retains failed drafts and captured revisions, prevents duplicate saves or dismissal while pending, and stays mounted through the close transition. The period table uses TanStack Table with shared shadcn presentation. `employmentPage` and `employmentHistoryPage` are independently validated, one-based URL state. Each server page contains at most five entries. The server records an audit note for creation, correction and voiding. History retains before and after dates, operation, actor, timestamp, and earlier explanations. Voiding excludes a period from eligibility and retains its audit.

Migration `0056_employee_employment_periods.sql` adds period/audit tables and the employee-wide revision, with no fabricated legacy periods. The service re-reads and share-locks current actor authorization, locks the target employee, rejects stale revisions and inclusive overlaps, and commits the dates, revision and audit atomically. Database checks also enforce date bounds and one non-voided open period per employee.

The private `readEmploymentEligibility(tx, input)` service reads at most 366 calendar dates and returns a revision and confirmed overlapping intervals, or an explicit `unknown` state when no authoritative periods exist. The caller must authorize the employee and use its own consistent transaction. Confirmed dates are supplied by HR; legacy completeness is never inferred from the account. Payment preparation rejects unknown eligibility and revalidates employment before publication; automatic daily earnings reconciliation remains deferred. Employment periods alone do not determine payable days, prove absence or authorize a deduction.

## Configurable pay rates

`/manage/payroll/rates`, titled `ანაზღაურების წესები`, holds the company-wide attendance pay rules that were fixed in code until 2026-12-07:

- Three daily bands (daytime, evening and night) whose start times are adjustable on a 15-minute grid. The bands always run in that order and cover the whole day, so a night band may cross midnight. Daytime is always paid at the base rate.
- Evening, night and hourly rest-day premiums, the fixed-salary rest-day bonus percentage and its calculation method, the GPS premium and its once-per-job-per-day allowance.
- Two internal review limits: extra daytime time allowed beyond the schedule and the short rest-day shift threshold. They raise review flags only and never change an amount.

Percentages are of the base rate (100-300%). The non-stacking priority stays fixed: GPS, then rest day, then the daily band.

Every save is an append-only `payroll_rate_policy` event (migration `0082_payroll_rate_policy.sql`) with the actor, an optional reason (5-500 characters when given), the time and a start month. An empty reason stores a default Georgian note, so every audit row still explains itself. A change applies from the first day of its company-local earning month. The page defaults to next month so one payslip never mixes two rate sets. The current month can be chosen only while it has no published payment. A scheduled change can be cancelled, with an optional reason, until its month has a published payment; the cancellation is another event, so history is never rewritten. For a month, the latest active change starting on or before it applies, with the higher version winning a same-month tie. Months without any change use the original rules (`DEFAULT_PAYROLL_RATE_RULES`), so existing calculations and HR review decisions stay valid. A changed GPS or fixed-bonus percentage is added to the item source hash only when it differs from the default, so earlier decisions are flagged as stale only when the rate behind them really changed.

### Fixed-salary rest-day bonus method

The bonus applies only to employees whose effective-dated `autoRestDayBonusEnabled` switch is on, for any closed attendance on a scheduled rest day. The rates page offers two methods, and the method is part of the dated rule set, so it changes only from its start month:

- **სრული დღე** (`day`, the original and default method): monthly salary divided by the month's scheduled working days, times the bonus percentage, for any amount of work that day. It counts automatically. HR or an administrator can still approve, adjust or void it, and a shift shorter than the short-shift threshold is flagged for review.
- **ნამუშევარი საათები** (`hour`): the hourly rate is the monthly salary divided by the month's scheduled hours, rounded half-up to whole tetri. The bonus is that rate times the hours worked on the rest day times the bonus percentage, priced like hourly pay. Like hourly pay, sessions are split at local midnight: an overnight session that starts on a rest day earns the bonus only until midnight when the next day is a working day, and a session that starts the evening before a rest day earns it from midnight on. An open session started on the rest day proposes 0 GEL with an incomplete-attendance flag until it closes. For example, 2,100 GEL with 189 scheduled hours gives 11.11 GEL per hour, so 3 hours at 130% propose 43.33 GEL. Each bonus is a proposal: it stays out of every total and the monthly bonus column until a user with `payroll.attendance.review` (HR, administrators and owners) approves or adjusts it on `/manage/payroll/review`. If the attendance or salary behind an approved bonus changes, the decision becomes stale and the bonus is held again. A scheduled day without usable hours flags the divisor for review. The short-shift flag is not raised, because short work is already paid less.

Company non-working days marked on `/manage/schedule` resolve as rest days in the retained schedule history for every employee. They therefore leave the month's scheduled working days and hours, which raises the daily and hourly divisor rates (for example, January 2027 with 1-2 January marked has 20 instead of 21 working days, so 2,100 GEL gives 105 GEL per day instead of 100 GEL). Work on such a date earns the fixed-salary rest-day bonus when the employee's switch is on, and hourly employees are paid at the rest-day percentage. The fixed monthly salary itself is unchanged, and the date never raises a missing-day flag. Only future dates can be marked or unmarked, so calculated history does not shift.

Versions saved before the method existed have no `fixedRestDayBasis` and are read as `day`. Per-day bonuses keep their original source hashes; hour-based bonuses add the method, the month's scheduled seconds and the percentage to their hash.

Reads require `manage.access` with `payroll.read.all` or `payroll.configure`; saving and cancelling require `payroll.configure`, rechecked from the stored account inside the locked transaction. Writes are serialized by an advisory lock and an expected-version check. The page shows the rules in force, scheduled changes, a live preview of every changed value with a 20 GEL/hour example, and a paginated history. `/manage/payroll/review` reads the same month-specific rules for its band headers, breakdowns and rules popover, and each calculated item keeps the multiplier it was priced with.

Employees see the rules that affect their own pay type on `/payroll`, together with a notice for an already scheduled change. Hourly employees see the bands, premiums and GPS rule; fixed-salary employees see the rest-day bonus. Review limits, authors and reasons stay internal.

Per-employee overrides are not implemented. The rules are stored as one validated `RateRules` object, so a later override table can reuse the same shape and effective month and be resolved before the company timeline.

## Salary workspace and assignment

Every signed-in employee has `ხელფასი` at `/payroll`. It shows the current agreed monthly amount or hourly rate, next scheduled change, paginated rate history and published payroll by earning month. The calendar-month filter and pagination run on the server.

Administrators, accountants and owners can open `ხელფასები` at `/manage/payroll` with `manage.access` and `payroll.read.all`. The directory has validated URL search, employment-status/type filters, name ordering, SQL pagination and separate counts for monthly/hourly/unconfigured employees. The full-width detail at `/manage/payroll/$userId` shows an individual employee’s current agreement, scheduled change and administrative history. Rate setting additionally requires `payroll.terms.manage`. Setting one's own salary additionally requires `payroll.terms.manage.self`, which is granted by default only to `admin` and `owner` roles. The company configuration remains at `/manage/payroll/settings`, and the salary directory, monthly payroll, adjustments and settings pages share section navigation.

The directory filters sit directly above the table. Click an employee's row to open their salary detail and assign salary terms. The employee name is the keyboard-accessible link. The Sheet captures each target's expected version and requires salary type, exact take-home amount in lari and an effective date. The salary editor records an automatic audit note, and existing reasons remain in history. Failed saves retain the draft. Pending saves block repeated submission and dismissal. No salary is guessed or seeded from attendance or account records.

Migration `0057_employee_salary_terms.sql` adds immutable salary-term versions. Dates are inclusive company-local dates. For a date, the greatest effective date on or before it wins, with the greatest version breaking same-day ties. Later edits for earlier dates retain existing future changes. To correct a scheduled agreement, record the replacement at its effective date. Exact integer tetri and explicit `GEL` currency are persisted; decimal text is validated before conversion. Lari formatting stays Georgian even when a browser lacks Georgian ICU currency support.

Writers recheck current persisted authorization, lock target employees in a deterministic order, compare expected versions and insert the full audited agreement in one transaction. Bulk assignments either all commit or all roll back. No mutation changes a prior agreement. The simple monthly workspace snapshots dated salary terms, checks confirmed employment and revalidates sources at publication. Partial months and changing rates use a confirmed base. Backdated changes preserve historical statements and published payments.

## Retired deduction review

The former deduction review routes redirect to the combined adjustments tab. Migration `0091_retire_payroll_payouts.sql` drops the old proposal and decision tables, which no code had read since the review was retired. The unified workspace uses the existing monthly payroll permissions and tables.
