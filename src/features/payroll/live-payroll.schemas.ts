import { z } from 'zod'
import { attendancePayrollPeriodSchema } from './attendance-payroll.schemas'
import {
  payrollMonthSchema,
  salaryDirectorySchema,
  salarySelfSearchSchema,
} from './salary.schemas'

const searchFlag = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .optional()
  .transform((value) => value === true || value === 'true')

/** URL state of the live salaries table. `view` survives only to redirect old adjustment links. */
export const livePayrollSearchSchema = z.object(
  {
    view: z.literal('bonuses', { error: 'განყოფილება არასწორია.' }).optional(),
    month: payrollMonthSchema.optional(),
    period: attendancePayrollPeriodSchema.optional().default('all'),
    q: salaryDirectorySchema.shape.q,
    /** Only employees whose pay needs a decision or missing setup. */
    onlyFlagged: searchFlag,
    /** Shows the hourly band columns (standard, evening, night, rest day, GPS). */
    details: searchFlag,
    page: salaryDirectorySchema.shape.page,
  },
  { error: 'ხელფასების ფილტრები არასწორია.' },
)

/** Server input: only fields that change the result. */
export const livePayrollRequestSchema = livePayrollSearchSchema.omit({
  view: true,
  details: true,
})

export type LivePayrollSearch = z.infer<typeof livePayrollSearchSchema>
export type LivePayrollRequest = z.infer<typeof livePayrollRequestSchema>

/** The employee's own live month on /payroll. The subject always comes from the session. */
export const myLivePayrollRequestSchema = z.strictObject(
  {
    month: payrollMonthSchema.optional(),
    period: attendancePayrollPeriodSchema.optional().default('all'),
  },
  { error: 'მოთხოვნა არასწორია.' },
)

/** /payroll URL state: the live month and half, kept apart from the archive's `month` filter. */
export const mySalaryPageSearchSchema = salarySelfSearchSchema.extend({
  liveMonth: payrollMonthSchema.optional(),
  livePeriod: attendancePayrollPeriodSchema.optional().default('all'),
})

export type MyLivePayrollRequest = z.infer<typeof myLivePayrollRequestSchema>
