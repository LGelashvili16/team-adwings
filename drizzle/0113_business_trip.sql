CREATE TABLE "business_trip" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"title" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"daily_allowance_minor" integer NOT NULL,
	"origin_office_version" integer NOT NULL,
	"origin_latitude" double precision NOT NULL,
	"origin_longitude" double precision NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"cancel_reason" text DEFAULT '' NOT NULL,
	"cancelled_at" timestamp with time zone,
	"revision" integer DEFAULT 0 NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "business_trip_valid" CHECK (length("business_trip"."title") between 1 and 120
        and "business_trip"."end_date" >= "business_trip"."start_date"
        and "business_trip"."end_date" - "business_trip"."start_date" <= 92
        and "business_trip"."daily_allowance_minor" between 0 and 100000
        and "business_trip"."origin_office_version" > 0
        and "business_trip"."origin_latitude" between -85 and 85
        and "business_trip"."origin_longitude" between -180 and 180
        and "business_trip"."revision" >= 0
        and "business_trip"."status" in ('active', 'cancelled')
        and (("business_trip"."status" = 'active' and "business_trip"."cancelled_at" is null and "business_trip"."cancel_reason" = '')
          or ("business_trip"."status" = 'cancelled' and "business_trip"."cancelled_at" is not null and length("business_trip"."cancel_reason") between 5 and 500)))
);
--> statement-breakpoint
CREATE TABLE "business_trip_drive" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"trip_id" uuid NOT NULL,
	"from_stop_id" uuid,
	"to_stop_id" uuid,
	"route_meters" integer NOT NULL,
	"route_seconds" integer NOT NULL,
	"route_source" text NOT NULL,
	"route_checked_at" timestamp with time zone NOT NULL,
	"manual_reason" text DEFAULT '' NOT NULL,
	CONSTRAINT "business_trip_drive_once" UNIQUE NULLS NOT DISTINCT("trip_id","from_stop_id","to_stop_id"),
	CONSTRAINT "business_trip_drive_valid" CHECK (("business_trip_drive"."from_stop_id" is not null or "business_trip_drive"."to_stop_id" is not null)
        and ("business_trip_drive"."from_stop_id" is null or "business_trip_drive"."to_stop_id" is null or "business_trip_drive"."from_stop_id" <> "business_trip_drive"."to_stop_id")
        and "business_trip_drive"."route_meters" between 0 and 2000000
        and "business_trip_drive"."route_seconds" between 0 and 604800
        and "business_trip_drive"."route_source" in ('osrm', 'geoapify', 'computed', 'manual')
        and (("business_trip_drive"."route_source" = 'manual' and length("business_trip_drive"."manual_reason") between 5 and 500)
          or ("business_trip_drive"."route_source" <> 'manual' and "business_trip_drive"."manual_reason" = '')))
);
--> statement-breakpoint
CREATE TABLE "business_trip_event" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"trip_id" uuid NOT NULL,
	"actor_id" text NOT NULL,
	"action" text NOT NULL,
	"reason" text NOT NULL,
	"before" jsonb,
	"after" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "business_trip_event_valid" CHECK ("business_trip_event"."action" in ('created', 'updated', 'route_recalculated', 'drive_corrected', 'cancelled')
        and length("business_trip_event"."reason") between 1 and 500)
);
--> statement-breakpoint
CREATE TABLE "business_trip_member" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"trip_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "business_trip_member_dates_valid" CHECK ("business_trip_member"."end_date" >= "business_trip_member"."start_date")
);
--> statement-breakpoint
CREATE TABLE "business_trip_stop" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"trip_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"label" text NOT NULL,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	"arrival_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "business_trip_stop_valid" CHECK ("business_trip_stop"."position" between 0 and 19
        and length("business_trip_stop"."label") between 1 and 200
        and "business_trip_stop"."latitude" between -85 and 85
        and "business_trip_stop"."longitude" between -180 and 180)
);
--> statement-breakpoint
ALTER TABLE "business_trip" ADD CONSTRAINT "business_trip_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_trip_drive" ADD CONSTRAINT "business_trip_drive_trip_id_business_trip_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."business_trip"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_trip_drive" ADD CONSTRAINT "business_trip_drive_from_stop_id_business_trip_stop_id_fk" FOREIGN KEY ("from_stop_id") REFERENCES "public"."business_trip_stop"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_trip_drive" ADD CONSTRAINT "business_trip_drive_to_stop_id_business_trip_stop_id_fk" FOREIGN KEY ("to_stop_id") REFERENCES "public"."business_trip_stop"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_trip_event" ADD CONSTRAINT "business_trip_event_trip_id_business_trip_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."business_trip"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_trip_event" ADD CONSTRAINT "business_trip_event_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_trip_member" ADD CONSTRAINT "business_trip_member_trip_id_business_trip_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."business_trip"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_trip_member" ADD CONSTRAINT "business_trip_member_employee_id_employee_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employee"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_trip_stop" ADD CONSTRAINT "business_trip_stop_trip_id_business_trip_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."business_trip"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "business_trip_dates" ON "business_trip" USING btree ("start_date","end_date");--> statement-breakpoint
CREATE INDEX "business_trip_status_start" ON "business_trip" USING btree ("status","start_date");--> statement-breakpoint
CREATE INDEX "business_trip_event_trip" ON "business_trip_event" USING btree ("trip_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "business_trip_member_once" ON "business_trip_member" USING btree ("trip_id","employee_id");--> statement-breakpoint
CREATE INDEX "business_trip_member_employee_dates" ON "business_trip_member" USING btree ("employee_id","start_date","end_date");--> statement-breakpoint
CREATE INDEX "business_trip_stop_trip" ON "business_trip_stop" USING btree ("trip_id","position");