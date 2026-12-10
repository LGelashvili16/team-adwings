ALTER TABLE "gps_job_visit" DROP CONSTRAINT "gps_job_visit_state_valid";--> statement-breakpoint
ALTER TABLE "gps_job_visit_crew" DROP CONSTRAINT "gps_job_visit_crew_outcome_valid";--> statement-breakpoint
ALTER TABLE "gps_job_visit_crew" DROP CONSTRAINT "gps_job_visit_crew_attendance_session_id_attendance_session_id_fk";
--> statement-breakpoint
-- GPS visits no longer clock crews in or out. Attendance sessions they created stay as ordinary
-- attendance records; only the links are dropped. Crew rows become the separate GPS counter:
-- everyone except members whose account was inactive at entry is now recorded, including those
-- earlier skipped only because automatic clock-in found no schedule.
UPDATE "gps_job_visit_crew" SET "outcome" = 'recorded' WHERE "outcome" <> 'ineligible' OR "conflict_reason" <> 'თანამშრომლის ანგარიში არააქტიურია.';--> statement-breakpoint
ALTER TABLE "attendance_session" DROP COLUMN "gps_visit_id";--> statement-breakpoint
ALTER TABLE "job_geofence_setting" DROP COLUMN "auto_attendance_enabled";--> statement-breakpoint
ALTER TABLE "gps_job_visit" DROP COLUMN "mode";--> statement-breakpoint
ALTER TABLE "gps_job_visit_crew" DROP COLUMN "attendance_session_id";--> statement-breakpoint
ALTER TABLE "gps_job_visit_crew" DROP COLUMN "conflict_reason";--> statement-breakpoint
ALTER TABLE "gps_job_visit" ADD CONSTRAINT "gps_job_visit_state_valid" CHECK ("gps_job_visit"."status" in ('open', 'completed', 'uncertain') and "gps_job_visit"."on_site_seconds" >= 0 and "gps_job_visit"."geofence_diameter" > 0 and "gps_job_visit"."geofence_version" >= 0);--> statement-breakpoint
ALTER TABLE "gps_job_visit_crew" ADD CONSTRAINT "gps_job_visit_crew_outcome_valid" CHECK ("gps_job_visit_crew"."outcome" in ('recorded', 'ineligible') and "gps_job_visit_crew"."on_site_seconds" >= 0);