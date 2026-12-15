CREATE TABLE "attendance_gps_departure" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"session_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"device_id" uuid NOT NULL,
	"trigger" text NOT NULL,
	"outcome" text NOT NULL,
	"departed_at" timestamp with time zone,
	"flag_reason" text,
	"office_crossing_id" uuid,
	"visit_id" uuid,
	"stops" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attendance_gps_departure_valid" CHECK ("attendance_gps_departure"."trigger" in ('office_exit', 'job_arrival') and (("attendance_gps_departure"."outcome" = 'closed' and "attendance_gps_departure"."departed_at" is not null and "attendance_gps_departure"."flag_reason" is null) or ("attendance_gps_departure"."outcome" = 'flagged' and "attendance_gps_departure"."departed_at" is null and "attendance_gps_departure"."flag_reason" in ('trip_before_session', 'no_clear_trip'))) and (("attendance_gps_departure"."trigger" = 'office_exit' and "attendance_gps_departure"."office_crossing_id" is not null) or ("attendance_gps_departure"."trigger" = 'job_arrival' and "attendance_gps_departure"."visit_id" is not null)))
);
--> statement-breakpoint
ALTER TABLE "gps_office_crossing" DROP CONSTRAINT "gps_office_crossing_valid";--> statement-breakpoint
ALTER TABLE "gps_office_crossing" ADD COLUMN "silent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "attendance_gps_departure" ADD CONSTRAINT "attendance_gps_departure_session_id_attendance_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."attendance_session"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_gps_departure" ADD CONSTRAINT "attendance_gps_departure_employee_id_employee_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employee"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_gps_departure" ADD CONSTRAINT "attendance_gps_departure_job_id_job_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."job"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_gps_departure" ADD CONSTRAINT "attendance_gps_departure_device_id_gps_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."gps_device"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_gps_departure" ADD CONSTRAINT "attendance_gps_departure_office_crossing_id_gps_office_crossing_id_fk" FOREIGN KEY ("office_crossing_id") REFERENCES "public"."gps_office_crossing"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_gps_departure" ADD CONSTRAINT "attendance_gps_departure_visit_id_gps_job_visit_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."gps_job_visit"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_gps_departure_session_once" ON "attendance_gps_departure" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "attendance_gps_departure_employee" ON "attendance_gps_departure" USING btree ("employee_id","created_at");--> statement-breakpoint
ALTER TABLE "gps_office_crossing" ADD CONSTRAINT "gps_office_crossing_valid" CHECK ("gps_office_crossing"."kind" in ('exit', 'entry') and "gps_office_crossing"."office_version" > 0 and (not "gps_office_crossing"."silent" or "gps_office_crossing"."kind" = 'exit'));