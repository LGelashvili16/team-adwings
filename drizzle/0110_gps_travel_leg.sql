CREATE TABLE "job_travel_distance" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"job_id" uuid NOT NULL,
	"distance_meters" integer,
	"effective_month" text NOT NULL,
	"actor_id" text NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_travel_distance_valid" CHECK (("job_travel_distance"."distance_meters" is null or "job_travel_distance"."distance_meters" between 100 and 1000000)
        and "job_travel_distance"."effective_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
        and length(trim("job_travel_distance"."reason")) between 5 and 500)
);
--> statement-breakpoint
CREATE TABLE "gps_travel_leg" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"device_id" uuid NOT NULL,
	"origin_kind" text NOT NULL,
	"origin_crossing_id" uuid,
	"origin_visit_id" uuid,
	"destination_kind" text NOT NULL,
	"destination_crossing_id" uuid,
	"destination_visit_id" uuid,
	"departed_at" timestamp with time zone NOT NULL,
	"arrived_at" timestamp with time zone,
	"work_date" date NOT NULL,
	"timezone" text NOT NULL,
	"from_latitude" double precision,
	"from_longitude" double precision,
	"to_latitude" double precision,
	"to_longitude" double precision,
	"straight_line_meters" integer,
	"office_distance_job_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gps_travel_leg_valid" CHECK ((
        ("gps_travel_leg"."origin_kind" = 'office_exit' and "gps_travel_leg"."origin_crossing_id" is not null and "gps_travel_leg"."origin_visit_id" is null)
        or ("gps_travel_leg"."origin_kind" = 'visit_exit' and "gps_travel_leg"."origin_visit_id" is not null and "gps_travel_leg"."origin_crossing_id" is null)
      ) and (
        ("gps_travel_leg"."destination_kind" = 'visit_entry' and "gps_travel_leg"."destination_visit_id" is not null and "gps_travel_leg"."destination_crossing_id" is null and "gps_travel_leg"."arrived_at" is not null)
        or ("gps_travel_leg"."destination_kind" = 'office_entry' and "gps_travel_leg"."destination_crossing_id" is not null and "gps_travel_leg"."destination_visit_id" is null and "gps_travel_leg"."arrived_at" is not null)
        or ("gps_travel_leg"."destination_kind" = 'not_returned' and "gps_travel_leg"."destination_crossing_id" is null and "gps_travel_leg"."destination_visit_id" is null and "gps_travel_leg"."arrived_at" is null)
      ) and ("gps_travel_leg"."arrived_at" is null or "gps_travel_leg"."arrived_at" >= "gps_travel_leg"."departed_at")
      and ("gps_travel_leg"."straight_line_meters" is null or "gps_travel_leg"."straight_line_meters" >= 0)
      and (("gps_travel_leg"."from_latitude" is null) = ("gps_travel_leg"."from_longitude" is null))
      and (("gps_travel_leg"."to_latitude" is null) = ("gps_travel_leg"."to_longitude" is null)))
);
--> statement-breakpoint
CREATE TABLE "gps_travel_leg_crew_visit" (
	"leg_id" uuid NOT NULL,
	"visit_id" uuid NOT NULL,
	CONSTRAINT "gps_travel_leg_crew_visit_leg_id_visit_id_pk" PRIMARY KEY("leg_id","visit_id")
);
--> statement-breakpoint
ALTER TABLE "payroll_attendance_decision" DROP CONSTRAINT "payroll_attendance_decision_kind_action";--> statement-breakpoint
ALTER TABLE "job_travel_distance" ADD CONSTRAINT "job_travel_distance_job_id_job_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."job"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_travel_distance" ADD CONSTRAINT "job_travel_distance_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gps_travel_leg" ADD CONSTRAINT "gps_travel_leg_device_id_gps_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."gps_device"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gps_travel_leg" ADD CONSTRAINT "gps_travel_leg_origin_crossing_id_gps_office_crossing_id_fk" FOREIGN KEY ("origin_crossing_id") REFERENCES "public"."gps_office_crossing"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gps_travel_leg" ADD CONSTRAINT "gps_travel_leg_origin_visit_id_gps_job_visit_id_fk" FOREIGN KEY ("origin_visit_id") REFERENCES "public"."gps_job_visit"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gps_travel_leg" ADD CONSTRAINT "gps_travel_leg_destination_crossing_id_gps_office_crossing_id_fk" FOREIGN KEY ("destination_crossing_id") REFERENCES "public"."gps_office_crossing"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gps_travel_leg" ADD CONSTRAINT "gps_travel_leg_destination_visit_id_gps_job_visit_id_fk" FOREIGN KEY ("destination_visit_id") REFERENCES "public"."gps_job_visit"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gps_travel_leg" ADD CONSTRAINT "gps_travel_leg_office_distance_job_id_job_id_fk" FOREIGN KEY ("office_distance_job_id") REFERENCES "public"."job"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gps_travel_leg_crew_visit" ADD CONSTRAINT "gps_travel_leg_crew_visit_leg_id_gps_travel_leg_id_fk" FOREIGN KEY ("leg_id") REFERENCES "public"."gps_travel_leg"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gps_travel_leg_crew_visit" ADD CONSTRAINT "gps_travel_leg_crew_visit_visit_id_gps_job_visit_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."gps_job_visit"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "job_travel_distance_job_month" ON "job_travel_distance" USING btree ("job_id","effective_month" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "gps_travel_leg_origin_crossing" ON "gps_travel_leg" USING btree ("origin_crossing_id") WHERE "gps_travel_leg"."origin_crossing_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "gps_travel_leg_origin_visit" ON "gps_travel_leg" USING btree ("origin_visit_id") WHERE "gps_travel_leg"."origin_visit_id" is not null;--> statement-breakpoint
CREATE INDEX "gps_travel_leg_work_date" ON "gps_travel_leg" USING btree ("work_date");--> statement-breakpoint
CREATE INDEX "gps_travel_leg_device_departed" ON "gps_travel_leg" USING btree ("device_id","departed_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "gps_travel_leg_destination_visit" ON "gps_travel_leg" USING btree ("destination_visit_id");--> statement-breakpoint
CREATE INDEX "gps_travel_leg_destination_crossing" ON "gps_travel_leg" USING btree ("destination_crossing_id");--> statement-breakpoint
CREATE INDEX "gps_travel_leg_office_job" ON "gps_travel_leg" USING btree ("office_distance_job_id");--> statement-breakpoint
CREATE INDEX "gps_travel_leg_crew_visit_visit" ON "gps_travel_leg_crew_visit" USING btree ("visit_id");--> statement-breakpoint
ALTER TABLE "payroll_attendance_decision" ADD CONSTRAINT "payroll_attendance_decision_kind_action" CHECK ("payroll_attendance_decision"."item_kind" in ('fixed_rest_day_bonus', 'fixed_overtime', 'fixed_evening_premium', 'salary_start_check', 'missing_scheduled_day', 'hourly_earning', 'gps_job_earning', 'gps_travel', 'fixed_gps_travel', 'gps_conflict') and "payroll_attendance_decision"."action" in ('approved', 'overridden', 'voided', 'resolved', 'converted'));