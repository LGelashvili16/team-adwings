CREATE TABLE "complaint_read" (
	"user_id" text NOT NULL,
	"complaint_id" uuid NOT NULL,
	"read_revision" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "complaint_read_user_id_complaint_id_pk" PRIMARY KEY("user_id","complaint_id"),
	CONSTRAINT "complaint_read_revision_valid" CHECK ("complaint_read"."read_revision" >= 0)
);
--> statement-breakpoint
ALTER TABLE "complaint" ADD COLUMN "read_baseline_revision" integer;--> statement-breakpoint
-- Existing complaints start as read at their current revision; only later activity lights a dot.
UPDATE "complaint" SET "read_baseline_revision" = "revision";--> statement-breakpoint
ALTER TABLE "complaint_read" ADD CONSTRAINT "complaint_read_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "complaint_read" ADD CONSTRAINT "complaint_read_complaint_id_complaint_id_fk" FOREIGN KEY ("complaint_id") REFERENCES "public"."complaint"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "complaint" ADD CONSTRAINT "complaint_read_baseline_valid" CHECK ("complaint"."read_baseline_revision" is null or "complaint"."read_baseline_revision" between 0 and "complaint"."revision");