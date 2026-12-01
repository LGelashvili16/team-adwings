ALTER TABLE "day_off_setting" ALTER COLUMN "default_days" SET DEFAULT 3;--> statement-breakpoint
UPDATE "day_off_setting" SET "default_days" = 3 WHERE "id" = 1 AND "revision" = 0 AND "default_days" = 4;
