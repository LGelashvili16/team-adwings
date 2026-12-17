CREATE TABLE "gps_job_visit_crew_change" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"visit_id" uuid NOT NULL,
	"actor_id" text NOT NULL,
	"source" text NOT NULL,
	"removed_employee_id" uuid,
	"added_employee_id" uuid,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gps_job_visit_crew_change_valid" CHECK ("gps_job_visit_crew_change"."source" in ('hr_correction', 'job_assignment') and ("gps_job_visit_crew_change"."removed_employee_id" is not null or "gps_job_visit_crew_change"."added_employee_id" is not null) and "gps_job_visit_crew_change"."removed_employee_id" is distinct from "gps_job_visit_crew_change"."added_employee_id" and length(trim("gps_job_visit_crew_change"."reason")) between 5 and 500)
);
--> statement-breakpoint
ALTER TABLE "gps_job_visit_crew" DROP CONSTRAINT "gps_job_visit_crew_outcome_valid";--> statement-breakpoint
ALTER TABLE "attendance_gps_departure" ADD COLUMN "crew_corrected_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "gps_job_visit_crew" ADD COLUMN "revision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "gps_job_visit_crew_change" ADD CONSTRAINT "gps_job_visit_crew_change_visit_id_gps_job_visit_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."gps_job_visit"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gps_job_visit_crew_change" ADD CONSTRAINT "gps_job_visit_crew_change_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gps_job_visit_crew_change" ADD CONSTRAINT "gps_job_visit_crew_change_removed_employee_id_employee_id_fk" FOREIGN KEY ("removed_employee_id") REFERENCES "public"."employee"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gps_job_visit_crew_change" ADD CONSTRAINT "gps_job_visit_crew_change_added_employee_id_employee_id_fk" FOREIGN KEY ("added_employee_id") REFERENCES "public"."employee"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gps_job_visit_crew_change_visit" ON "gps_job_visit_crew_change" USING btree ("visit_id","created_at");--> statement-breakpoint
ALTER TABLE "gps_job_visit_crew" ADD CONSTRAINT "gps_job_visit_crew_outcome_valid" CHECK ("gps_job_visit_crew"."outcome" in ('recorded', 'ineligible', 'removed') and "gps_job_visit_crew"."on_site_seconds" >= 0 and "gps_job_visit_crew"."revision" >= 0);