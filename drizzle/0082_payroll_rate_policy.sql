CREATE TABLE "payroll_rate_policy" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"version" integer NOT NULL,
	"effective_month" date NOT NULL,
	"rules" jsonb,
	"cancels_version" integer,
	"actor_id" text NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payroll_rate_policy_version_valid" CHECK ("payroll_rate_policy"."version" > 0),
	CONSTRAINT "payroll_rate_policy_month_valid" CHECK (extract(day from "payroll_rate_policy"."effective_month") = 1 and "payroll_rate_policy"."effective_month" between date '2000-01-01' and date '2100-12-01'),
	CONSTRAINT "payroll_rate_policy_kind_valid" CHECK (("payroll_rate_policy"."cancels_version" is null and jsonb_typeof("payroll_rate_policy"."rules") = 'object') or ("payroll_rate_policy"."cancels_version" is not null and "payroll_rate_policy"."rules" is null and "payroll_rate_policy"."cancels_version" < "payroll_rate_policy"."version")),
	CONSTRAINT "payroll_rate_policy_reason_valid" CHECK (length(trim("payroll_rate_policy"."reason")) between 5 and 500)
);
--> statement-breakpoint
ALTER TABLE "payroll_rate_policy" ADD CONSTRAINT "payroll_rate_policy_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payroll_rate_policy_version" ON "payroll_rate_policy" USING btree ("version");--> statement-breakpoint
CREATE INDEX "payroll_rate_policy_effective" ON "payroll_rate_policy" USING btree ("effective_month","version");--> statement-breakpoint
CREATE UNIQUE INDEX "payroll_rate_policy_cancels" ON "payroll_rate_policy" USING btree ("cancels_version") WHERE "payroll_rate_policy"."cancels_version" is not null;