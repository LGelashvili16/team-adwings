ALTER TABLE "business_trip" DROP CONSTRAINT "business_trip_valid";--> statement-breakpoint
ALTER TABLE "business_trip" ALTER COLUMN "origin_office_version" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "business_trip" ADD COLUMN "origin_label" text;--> statement-breakpoint
ALTER TABLE "business_trip" ADD CONSTRAINT "business_trip_valid" CHECK (length("business_trip"."title") between 1 and 120
        and "business_trip"."end_date" >= "business_trip"."start_date"
        and "business_trip"."end_date" - "business_trip"."start_date" <= 92
        and "business_trip"."daily_allowance_minor" between 0 and 100000
        and (("business_trip"."origin_office_version" > 0 and "business_trip"."origin_label" is null)
          or ("business_trip"."origin_office_version" is null and length("business_trip"."origin_label") between 1 and 200))
        and "business_trip"."origin_latitude" between -85 and 85
        and "business_trip"."origin_longitude" between -180 and 180
        and "business_trip"."revision" >= 0
        and "business_trip"."status" in ('active', 'cancelled')
        and (("business_trip"."status" = 'active' and "business_trip"."cancelled_at" is null and "business_trip"."cancel_reason" = '')
          or ("business_trip"."status" = 'cancelled' and "business_trip"."cancelled_at" is not null and length("business_trip"."cancel_reason") between 5 and 500)));