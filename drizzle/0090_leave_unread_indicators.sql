ALTER TABLE "leave_request" ADD COLUMN "requester_seen_revision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Existing requests start as seen at their current revision; only later reviews light a dot.
UPDATE "leave_request" SET "requester_seen_revision" = "revision";--> statement-breakpoint
ALTER TABLE "leave_request" ADD CONSTRAINT "leave_request_seen_revision_valid" CHECK ("leave_request"."requester_seen_revision" between 0 and "leave_request"."revision");
