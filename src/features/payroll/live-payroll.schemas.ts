import { z } from 'zod'
import { recordIdSchema } from '#/lib/route-schemas'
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
    /** Opens this employee's sheet on arrival, for links such as the attendance GPS chip. */
    employee: recordIdSchema.optional(),
    /** Day the opened sheet starts on. Ignored without `employee` or outside the month. */
    date: z
      .string()
      .regex(
        /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/,
        'თარიღი არასწორია.',
      )
      .optional(),
  },
  { error: 'ხელფასების ფილტრები არასწორია.' },
)

/** Server input: only fields that change the result. */
export const livePayrollRequestSchema = livePayrollSearchSchema.omit({
  view: true,
  details: true,
  employee: true,
  date: true,
})

/**
 * Excel and PDF export of the salaries table: the same month, half and filters, every page.
 * Values arrive as URL query strings, so the flag accepts `true` and `false` text.
 */
export const livePayrollExportSchema = livePayrollRequestSchema.omit({
  page: true,
})

export type LivePayrollExportRequest = z.infer<typeof livePayrollExportSchema>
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
