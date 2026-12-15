CREATE TABLE "attendance_night_lock" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"employee_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"clocked_out_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"lifted_at" timestamp with time zone,
	"lifted_by_id" text,
	"lift_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attendance_night_lock_window" CHECK ("attendance_night_lock"."ends_at" > "attendance_night_lock"."clocked_out_at"),
	CONSTRAINT "attendance_night_lock_lift_complete" CHECK (("attendance_night_lock"."lifted_at" is null and "attendance_night_lock"."lifted_by_id" is null and "attendance_night_lock"."lift_reason" is null) or ("attendance_night_lock"."lifted_at" is not null and "attendance_night_lock"."lifted_by_id" is not null and length(trim("attendance_night_lock"."lift_reason")) between 5 and 500))
);
--> statement-breakpoint
ALTER TABLE "attendance_night_lock" ADD CONSTRAINT "attendance_night_lock_employee_id_employee_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employee"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_night_lock" ADD CONSTRAINT "attendance_night_lock_session_id_attendance_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."attendance_session"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_night_lock" ADD CONSTRAINT "attendance_night_lock_lifted_by_id_user_id_fk" FOREIGN KEY ("lifted_by_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_night_lock_session_once" ON "attendance_night_lock" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "attendance_night_lock_employee" ON "attendance_night_lock" USING btree ("employee_id","ends_at" DESC NULLS LAST);