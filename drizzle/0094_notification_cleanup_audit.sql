CREATE TABLE "notification_cleanup_audit" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"actor_id" text NOT NULL,
	"retention_period" text NOT NULL,
	"cutoff_at" timestamp with time zone NOT NULL,
	"deleted_count" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_cleanup_audit_retention_period" CHECK ("notification_cleanup_audit"."retention_period" in ('1w', '2w', '1m', '3m', '6m', '1y')),
	CONSTRAINT "notification_cleanup_audit_deleted_count" CHECK ("notification_cleanup_audit"."deleted_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "notification_cleanup_audit" ADD CONSTRAINT "notification_cleanup_audit_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;