ALTER TABLE "complaint_activity" ADD COLUMN "revision" integer;--> statement-breakpoint
-- Each existing entry produced one complaint revision, starting at 0 for creation.
UPDATE "complaint_activity" AS "entry" SET "revision" = "ordered"."revision" FROM (SELECT "id", (row_number() OVER (PARTITION BY "complaint_id" ORDER BY "created_at", "id") - 1)::integer AS "revision" FROM "complaint_activity") AS "ordered" WHERE "ordered"."id" = "entry"."id";--> statement-breakpoint
ALTER TABLE "complaint_activity" ALTER COLUMN "revision" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "complaint_activity_revision" ON "complaint_activity" USING btree ("complaint_id","revision");--> statement-breakpoint
ALTER TABLE "complaint_activity" ADD CONSTRAINT "complaint_activity_revision_valid" CHECK ("complaint_activity"."revision" >= 0);
