CREATE TABLE "company_office" (
	"version" integer PRIMARY KEY NOT NULL,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	"diameter" smallint NOT NULL,
	"actor_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_office_valid" CHECK ("company_office"."version" > 0 and "company_office"."diameter" > 0 and "company_office"."latitude" between -85 and 85 and "company_office"."longitude" between -180 and 180)
);
--> statement-breakpoint
CREATE TABLE "gps_office_crossing" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"device_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"crossed_at" timestamp with time zone NOT NULL,
	"fix_id" uuid NOT NULL,
	"office_version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gps_office_crossing_valid" CHECK ("gps_office_crossing"."kind" in ('exit', 'entry') and "gps_office_crossing"."office_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "gps_office_presence" (
	"device_id" uuid PRIMARY KEY NOT NULL,
	"state" text NOT NULL,
	"office_version" integer NOT NULL,
	"candidate_since" timestamp with time zone,
	"candidate_fix_id" uuid,
	"last_fix_at" timestamp with time zone,
	"last_fix_id" uuid,
	"last_inside_fix_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gps_office_presence_state_valid" CHECK ("gps_office_presence"."state" in ('outside', 'pending_entry', 'inside', 'pending_exit') and "gps_office_presence"."office_version" > 0)
);
--> statement-breakpoint
ALTER TABLE "company_office" ADD CONSTRAINT "company_office_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gps_office_crossing" ADD CONSTRAINT "gps_office_crossing_device_id_gps_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."gps_device"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gps_office_crossing" ADD CONSTRAINT "gps_office_crossing_fix_id_gps_position_id_fk" FOREIGN KEY ("fix_id") REFERENCES "public"."gps_position"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gps_office_presence" ADD CONSTRAINT "gps_office_presence_device_id_gps_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."gps_device"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gps_office_presence" ADD CONSTRAINT "gps_office_presence_candidate_fix_id_gps_position_id_fk" FOREIGN KEY ("candidate_fix_id") REFERENCES "public"."gps_position"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gps_office_presence" ADD CONSTRAINT "gps_office_presence_last_fix_id_gps_position_id_fk" FOREIGN KEY ("last_fix_id") REFERENCES "public"."gps_position"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "gps_office_crossing_once" ON "gps_office_crossing" USING btree ("device_id","kind","fix_id");--> statement-breakpoint
CREATE INDEX "gps_office_crossing_device_recent" ON "gps_office_crossing" USING btree ("device_id","crossed_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "gps_office_crossing_fix" ON "gps_office_crossing" USING btree ("fix_id");