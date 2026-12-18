import { z } from 'zod'
import { accountDirectorySearchSchema } from '#/lib/account-directory.schemas'
import { recordIdSchema } from '#/lib/route-schemas'
import { employeeTimesheetSearchSchema } from '#/features/timesheets/timesheets.schemas'
import { scheduleDateSchema } from '#/features/scheduling/scheduling.schemas'
import { employmentDirectoryStatusSchema } from '#/features/employees/employment.schemas'

export const COMPANY_ATTENDANCE_PAGE_SIZES = [10, 20, 30, 40, 50] as const
export type CompanyAttendancePageSize =
  (typeof COMPANY_ATTENDANCE_PAGE_SIZES)[number]
export const DEFAULT_COMPANY_ATTENDANCE_PAGE_SIZE: CompanyAttendancePageSize = 20

export const companyAttendanceStatusFilterSchema = z.enum(
  [
    'all',
    'working',
    'recorded',
    'not-recorded',
    'business-trip',
    'needs-check',
    'blocked',
    'in-gps-zone',
  ],
  { error: 'დასწრების სტატუსი არასწორია.' },
)
export type CompanyAttendanceStatusFilter = z.infer<
  typeof companyAttendanceStatusFilterSchema
>

export const companyAttendanceSortSchema = z.enum(
  [
    ...accountDirectorySearchSchema.shape.sort.unwrap().options,
    'attendance-desc',
    'attendance-asc',
  ],
  { error: 'დალაგება არასწორია.' },
)
export type CompanyAttendanceSort = z.infer<typeof companyAttendanceSortSchema>

const pageSize = z
  .number({ error: 'ჩანაწერების რაოდენობა არასწორია.' })
  .int('ჩანაწერების რაოდენობა არასწორია.')
  .refine(
    (value): value is CompanyAttendancePageSize =>
      (COMPANY_ATTENDANCE_PAGE_SIZES as ReadonlyArray<number>).includes(value),
    'აირჩიეთ დასაშვები რაოდენობა.',
  )

const page = z
  .number({ error: 'გვერდი არასწორია.' })
  .int('გვერდი არასწორია.')
  .min(1, 'გვერდი არასწორია.')
  .max(100000, 'გვერდი არასწორია.')
export const attendanceDaySchema = scheduleDateSchema.refine(
  (value) => value >= '2000-01-01' && value <= '2100-12-31',
  'თარიღი დასაშვებ დიაპაზონს სცდება.',
)
export const attendanceDayFormSchema = z.object({ date: attendanceDaySchema })

export const companyAttendanceSearchSchema =
  accountDirectorySearchSchema.extend({
    sort: companyAttendanceSortSchema.optional(),
    userId: recordIdSchema.optional(),
    date: attendanceDaySchema.optional(),
    employment: employmentDirectoryStatusSchema.optional(),
    // Bookmarks may still carry a removed filter (inactive, auto-closed); show everyone instead of
    // an error page. The server schema below stays strict.
    attendance: companyAttendanceStatusFilterSchema.optional().catch(undefined),
    pageSize: pageSize.optional(),
  })
export const companyAttendanceListSchema = companyAttendanceSearchSchema
  .omit({ userId: true })
  .extend({
    attendance: companyAttendanceStatusFilterSchema.optional(),
    page: page.default(1),
    q: companyAttendanceSearchSchema.shape.q.default(''),
    sort: companyAttendanceSortSchema.default('name-asc'),
    pageSize: pageSize.default(DEFAULT_COMPANY_ATTENDANCE_PAGE_SIZE),
  })
export const attendanceRealtimeSchema = z
  .object({
    recipientId: z.string().min(1).max(256),
    changed: z.boolean(),
  })
  .strict()
const attendanceHistorySearchSchema = z.object({
  date: attendanceDaySchema.optional(),
})
export const companyAttendanceUserSearchSchema = attendanceHistorySearchSchema
  .extend(employeeTimesheetSearchSchema.shape)
  .extend({
    period: z
      .enum(['week', 'month'], { error: 'აირჩიეთ დასაშვები პერიოდი.' })
      .optional(),
  })
export const companyAttendanceUserSchema = attendanceHistorySearchSchema.extend(
  {
    userId: recordIdSchema,
    period: z
      .enum(['day', 'week', 'month'], { error: 'აირჩიეთ დასაშვები პერიოდი.' })
      .optional(),
  },
)
export const companyAttendanceQuerySchema = z.object({
  q: companyAttendanceSearchSchema.shape.q.unwrap(),
  state: companyAttendanceSearchSchema.shape.state.unwrap(),
})
