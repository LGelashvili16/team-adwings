-- The manual admin notification cleanup is replaced by an automatic 30-day retention task,
-- so its audit table is removed. Visit fix indexes keep the daily GPS point retention and its
-- restrict foreign-key checks fast while visits are kept permanently.
DROP TABLE "notification_cleanup_audit" CASCADE;--> statement-breakpoint
CREATE INDEX "gps_job_visit_entry_fix" ON "gps_job_visit" USING btree ("entry_fix_id");--> statement-breakpoint
CREATE INDEX "gps_job_visit_exit_fix" ON "gps_job_visit" USING btree ("exit_fix_id") WHERE "gps_job_visit"."exit_fix_id" is not null;
