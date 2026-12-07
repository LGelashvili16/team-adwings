CREATE TABLE "company_non_working_day" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"date" date NOT NULL,
	"name" text NOT NULL,
	"added_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" text,
	CONSTRAINT "company_non_working_day_name_valid" CHECK (length(trim("company_non_working_day"."name")) between 2 and 100),
	CONSTRAINT "company_non_working_day_date_valid" CHECK ("company_non_working_day"."date" between date '2000-01-01' and date '2100-12-31'),
	CONSTRAINT "company_non_working_day_removal_complete" CHECK (("company_non_working_day"."removed_at" is null) = ("company_non_working_day"."removed_by" is null))
);
--> statement-breakpoint
ALTER TABLE "company_non_working_day" ADD CONSTRAINT "company_non_working_day_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_non_working_day" ADD CONSTRAINT "company_non_working_day_removed_by_user_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "company_non_working_day_active_date" ON "company_non_working_day" USING btree ("date") WHERE "company_non_working_day"."removed_at" is null;--> statement-breakpoint
CREATE INDEX "company_non_working_day_date" ON "company_non_working_day" USING btree ("date","created_at");