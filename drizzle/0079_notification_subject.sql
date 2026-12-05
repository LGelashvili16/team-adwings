-- Pre-existing schema drift: the Drizzle schema already declares a 14 hour default, but no earlier migration applied it.
ALTER TABLE "attendance_session" ALTER COLUMN "max_open_hours" SET DEFAULT 14;--> statement-breakpoint
ALTER TABLE "attendance_setting" ALTER COLUMN "max_open_hours" SET DEFAULT 14;--> statement-breakpoint
ALTER TABLE "notification" ADD COLUMN "subject_user_id" text;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_subject_user_id_user_id_fk" FOREIGN KEY ("subject_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Attendance destinations already name the employee they concern. Self notifications keep no subject.
UPDATE "notification" n SET "subject_user_id" = n."destination"->>'userId'
WHERE n."destination"->>'kind' = 'attendance'
  AND n."destination"->>'userId' <> n."recipient_id"
  AND EXISTS (SELECT 1 FROM "user" u WHERE u."id" = n."destination"->>'userId');
--> statement-breakpoint
-- Clock reminders sent to the employee themself now open the clock page; older copies pointed at timesheets.
UPDATE "notification" n SET "destination" = jsonb_build_object('kind', 'attendance_clock', 'workDate', n."destination"->>'workDate')
WHERE n."destination"->>'kind' = 'attendance'
  AND n."destination"->>'userId' = n."recipient_id"
  AND split_part(n."event_key", ':', 1) IN ('checkin', 'checkout', 'excessive', 'auto-checkout-warning');--> statement-breakpoint
-- HR-recorded punches previously had no destination and relied on a title fallback.
UPDATE "notification" SET "destination" = '{"kind": "attendance_clock"}'::jsonb
WHERE "destination" IS NULL AND split_part("event_key", ':', 1) = 'punch';
