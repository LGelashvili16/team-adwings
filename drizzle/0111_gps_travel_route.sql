ALTER TABLE "gps_travel_leg" DROP CONSTRAINT "gps_travel_leg_valid";--> statement-breakpoint
ALTER TABLE "gps_travel_leg" ADD COLUMN "route_meters" integer;--> statement-breakpoint
ALTER TABLE "gps_travel_leg" ADD COLUMN "route_seconds" integer;--> statement-breakpoint
ALTER TABLE "gps_travel_leg" ADD COLUMN "route_checked_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "gps_travel_leg_route_pending" ON "gps_travel_leg" USING btree ("created_at") WHERE "gps_travel_leg"."route_meters" is null;--> statement-breakpoint
ALTER TABLE "gps_travel_leg" ADD CONSTRAINT "gps_travel_leg_valid" CHECK ((
        ("gps_travel_leg"."origin_kind" = 'office_exit' and "gps_travel_leg"."origin_crossing_id" is not null and "gps_travel_leg"."origin_visit_id" is null)
        or ("gps_travel_leg"."origin_kind" = 'visit_exit' and "gps_travel_leg"."origin_visit_id" is not null and "gps_travel_leg"."origin_crossing_id" is null)
      ) and (
        ("gps_travel_leg"."destination_kind" = 'visit_entry' and "gps_travel_leg"."destination_visit_id" is not null and "gps_travel_leg"."destination_crossing_id" is null and "gps_travel_leg"."arrived_at" is not null)
        or ("gps_travel_leg"."destination_kind" = 'office_entry' and "gps_travel_leg"."destination_crossing_id" is not null and "gps_travel_leg"."destination_visit_id" is null and "gps_travel_leg"."arrived_at" is not null)
        or ("gps_travel_leg"."destination_kind" = 'not_returned' and "gps_travel_leg"."destination_crossing_id" is null and "gps_travel_leg"."destination_visit_id" is null and "gps_travel_leg"."arrived_at" is null)
      ) and ("gps_travel_leg"."arrived_at" is null or "gps_travel_leg"."arrived_at" >= "gps_travel_leg"."departed_at")
      and ("gps_travel_leg"."straight_line_meters" is null or "gps_travel_leg"."straight_line_meters" >= 0)
      and (("gps_travel_leg"."route_meters" is null and "gps_travel_leg"."route_seconds" is null) or ("gps_travel_leg"."route_meters" > 0 and "gps_travel_leg"."route_seconds" > 0))
      and (("gps_travel_leg"."from_latitude" is null) = ("gps_travel_leg"."from_longitude" is null))
      and (("gps_travel_leg"."to_latitude" is null) = ("gps_travel_leg"."to_longitude" is null)));