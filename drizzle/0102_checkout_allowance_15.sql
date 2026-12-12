ALTER TABLE "attendance_setting" ALTER COLUMN "checkout_allowance_minutes" SET DEFAULT 15;--> statement-breakpoint
-- The allowance arrived in 0101 the same day with a 30-minute default that nobody chose; move those rows to the new 15-minute default.
UPDATE "attendance_setting" SET "checkout_allowance_minutes" = 15 WHERE "checkout_allowance_minutes" = 30;
