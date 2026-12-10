ALTER TABLE "announcement" ADD COLUMN "banner_tone" text;--> statement-breakpoint
ALTER TABLE "announcement" ADD COLUMN "banner_icon" text;--> statement-breakpoint
ALTER TABLE "announcement" ADD COLUMN "banner_expires_on" date;--> statement-breakpoint
ALTER TABLE "announcement" ADD CONSTRAINT "announcement_banner_tone_value" CHECK ("announcement"."banner_tone" in ('info', 'success', 'warning', 'critical'));--> statement-breakpoint
ALTER TABLE "announcement" ADD CONSTRAINT "announcement_banner_icon_value" CHECK ("announcement"."banner_icon" in ('info', 'sparkles', 'speakerphone', 'rocket', 'tool', 'calendar', 'alert', 'check'));--> statement-breakpoint
ALTER TABLE "announcement" ADD CONSTRAINT "announcement_banner_delivery" CHECK ("announcement"."banner_tone" is null and "announcement"."banner_icon" is null and "announcement"."banner_expires_on" is null
        or "announcement"."banner_tone" is not null and not "announcement"."show_on_login");