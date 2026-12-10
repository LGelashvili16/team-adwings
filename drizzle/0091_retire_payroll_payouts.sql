-- Payout recording and the payout settings page were retired on 2026-12-09.
-- Drops the payout schedule history, the unused legacy deduction review tables, and the
-- payout-only fields of monthly revisions. Recorded payments (payroll_payment) and the
-- salary snapshot, base and totals of monthly revisions stay, because the employee payment
-- archive and the paid-period locks still read them.
-- No CASCADE: an unexpected dependent object makes the migration fail instead of being dropped.
ALTER TABLE "payroll_payment" DROP CONSTRAINT "payroll_payment_policy_version_payroll_policy_version_fk";--> statement-breakpoint
ALTER TABLE "payroll_payment" DROP COLUMN "policy_version";--> statement-breakpoint
DROP TABLE "payroll_policy";--> statement-breakpoint
DROP TABLE "payroll_deduction_version";--> statement-breakpoint
DROP TABLE "payroll_deduction";--> statement-breakpoint
ALTER TABLE "payroll_monthly_entry" DROP CONSTRAINT "payroll_monthly_entry_payment_options";--> statement-breakpoint
ALTER TABLE "payroll_monthly_entry" DROP CONSTRAINT "payroll_monthly_entry_salary_snapshot";--> statement-breakpoint
ALTER TABLE "payroll_monthly_entry" DROP CONSTRAINT "payroll_monthly_entry_evidence";--> statement-breakpoint
ALTER TABLE "payroll_monthly_entry" DROP COLUMN "source_token";--> statement-breakpoint
ALTER TABLE "payroll_monthly_entry" DROP COLUMN "first_payment_minor";--> statement-breakpoint
ALTER TABLE "payroll_monthly_entry" DROP COLUMN "fine_stage";--> statement-breakpoint
ALTER TABLE "payroll_monthly_entry" DROP COLUMN "payment_dates";--> statement-breakpoint
ALTER TABLE "payroll_monthly_entry" ADD CONSTRAINT "payroll_monthly_entry_salary_snapshot" CHECK ("payroll_monthly_entry"."salary" is not null or ("payroll_monthly_entry"."status" <> 'finalized' and "payroll_monthly_entry"."base_minor" = 0 and "payroll_monthly_entry"."worked_seconds" = 0 and not "payroll_monthly_entry"."manual_base" and "payroll_monthly_entry"."base_reason" = ''));--> statement-breakpoint
ALTER TABLE "payroll_monthly_entry" ADD CONSTRAINT "payroll_monthly_entry_evidence" CHECK (length(trim("payroll_monthly_entry"."reason")) between 5 and 500 and length("payroll_monthly_entry"."base_reason") <= 500 and (not "payroll_monthly_entry"."manual_base" or length(trim("payroll_monthly_entry"."base_reason")) >= 5) and jsonb_typeof("payroll_monthly_entry"."adjustments") = 'array' and jsonb_array_length("payroll_monthly_entry"."adjustments") <= 20 and "payroll_monthly_entry"."command_hash" ~ '^[a-f0-9]{64}$');
