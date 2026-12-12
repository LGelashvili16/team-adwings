ALTER TABLE "announcement" ADD COLUMN "reminded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "announcement" ADD COLUMN "reminded_by_id" text;--> statement-breakpoint
ALTER TABLE "announcement" ADD CONSTRAINT "announcement_reminded_by_id_user_id_fk" FOREIGN KEY ("reminded_by_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "announcement" ADD CONSTRAINT "announcement_reminder_complete" CHECK (("announcement"."reminded_at" is null) = ("announcement"."reminded_by_id" is null));--> statement-breakpoint
ALTER TABLE "announcement" ADD CONSTRAINT "announcement_reminder_delivery" CHECK ("announcement"."reminded_at" is null or "announcement"."banner_tone" is not null or "announcement"."show_on_login");