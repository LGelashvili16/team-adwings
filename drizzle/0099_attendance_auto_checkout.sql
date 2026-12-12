CREATE TABLE "attendance_clock_block" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"employee_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"blocked_at" timestamp with time zone NOT NULL,
	"lifted_at" timestamp with time zone,
	"lifted_by_id" text,
	"lift_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attendance_clock_block_lift_complete" CHECK (("attendance_clock_block"."lifted_at" is null and "attendance_clock_block"."lifted_by_id" is null and "attendance_clock_block"."lift_reason" is null) or ("attendance_clock_block"."lifted_at" is not null and "attendance_clock_block"."lifted_by_id" is not null and length(trim("attendance_clock_block"."lift_reason")) between 5 and 500))
);
--> statement-breakpoint
ALTER TABLE "attendance_session" ADD COLUMN "cutoff_kind" text;--> statement-breakpoint
-- Former fixed-salary schedule cutoffs were expected closes without review, the meaning of the new evening cutoff.
UPDATE "attendance_session" SET "cutoff_kind" = 'evening' WHERE "schedule_cutoff_at" IS NOT NULL;--> statement-breakpoint
-- Sessions still open at deploy move to the new automatic clock-out with the default 19:00 and 10:00 times,
-- so none stays under the former 14-hour limit. 00:00 to 05:00 is the fixed early-morning after-hours window.
UPDATE "attendance_session" AS s
SET "schedule_cutoff_at" = c.cutoff_at, "cutoff_kind" = c.kind
FROM (
	SELECT o.id,
		CASE
			WHEN l.local_time < time '05:00' OR o.started_at >= l.evening THEN 'after_hours'
			ELSE 'evening'
		END AS kind,
		CASE
			WHEN l.local_time < time '05:00' THEN (l.local_date + time '10:00') AT TIME ZONE o.timezone
			WHEN o.started_at < l.evening THEN l.evening
			ELSE (l.local_date + 1 + time '10:00') AT TIME ZONE o.timezone
		END AS cutoff_at
	FROM "attendance_session" o
	CROSS JOIN LATERAL (
		SELECT (o.started_at AT TIME ZONE o.timezone)::date AS local_date,
			(o.started_at AT TIME ZONE o.timezone)::time AS local_time,
			greatest(
				((o.started_at AT TIME ZONE o.timezone)::date + time '19:00') AT TIME ZONE o.timezone,
				CASE WHEN o.expected_end_at > o.expected_start_at THEN o.expected_end_at END
			) AS evening
	) l
	WHERE o.ended_at IS NULL
) c
WHERE s.id = c.id;--> statement-breakpoint
ALTER TABLE "attendance_setting" ADD COLUMN "evening_checkout_time" time DEFAULT '19:00' NOT NULL;--> statement-breakpoint
ALTER TABLE "attendance_setting" ADD COLUMN "morning_checkout_time" time DEFAULT '10:00' NOT NULL;--> statement-breakpoint
ALTER TABLE "attendance_clock_block" ADD CONSTRAINT "attendance_clock_block_employee_id_employee_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employee"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_clock_block" ADD CONSTRAINT "attendance_clock_block_session_id_attendance_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."attendance_session"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_clock_block" ADD CONSTRAINT "attendance_clock_block_lifted_by_id_user_id_fk" FOREIGN KEY ("lifted_by_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_clock_block_one_active" ON "attendance_clock_block" USING btree ("employee_id") WHERE "attendance_clock_block"."lifted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_clock_block_session_once" ON "attendance_clock_block" USING btree ("session_id");--> statement-breakpoint
ALTER TABLE "attendance_session" ADD CONSTRAINT "attendance_cutoff_kind_valid" CHECK (("attendance_session"."cutoff_kind" is null or "attendance_session"."cutoff_kind" in ('evening', 'after_hours')) and ("attendance_session"."cutoff_kind" is null) = ("attendance_session"."schedule_cutoff_at" is null));--> statement-breakpoint
ALTER TABLE "attendance_setting" ADD CONSTRAINT "attendance_setting_checkout_times_valid" CHECK ("attendance_setting"."evening_checkout_time" between time '12:00' and time '23:59' and "attendance_setting"."morning_checkout_time" between time '06:00' and time '14:00');