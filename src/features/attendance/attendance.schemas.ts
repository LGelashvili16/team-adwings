import { z } from 'zod'
import { recordIdSchema } from '#/lib/route-schemas'
import { scheduleDateSchema } from '#/features/scheduling/scheduling.schemas'
import {
  MAX_FIXED_SALARY_CHECKOUT_GRACE_MINUTES,
  MAX_START_GRACE_MINUTES,
} from './attendance.rules'

const identifier = z.uuid({ error: 'ჩანაწერის იდენტიფიკატორი არასწორია.' })
export const checkInSchema = z.object(
  {
    requestId: identifier,
    expectedLastSessionId: identifier.nullable(),
    /** Company-local date explicitly confirmed for a scheduled rest day or an approved day off/leave. */
    confirmedNonWorkingDate: scheduleDateSchema.optional(),
  },
  { error: 'შესვლის მოთხოვნა არასწორია.' },
)
export const checkOutSchema = z.object(
  {
    sessionId: identifier,
    confirmEarly: z.boolean({
      error: 'დაადასტურეთ სამუშაო დღის ადრე დასრულება.',
    }),
  },
  { error: 'გასვლის მოთხოვნა არასწორია.' },
)

export const optionalAttendanceReasonSchema = z
  .string({ error: 'მიზეზი არასწორია.' })
  .trim()
  .max(500, 'მიზეზი არ უნდა აღემატებოდეს 500 სიმბოლოს.')
  .optional()
  .default('')
/** Optional reviewer note (შენიშვნა); the review audit keeps it as the decision's reason. */
const reviewNote = z
  .string({ error: 'შენიშვნა არასწორია.' })
  .trim()
  .max(500, 'შენიშვნა არ უნდა აღემატებოდეს 500 სიმბოლოს.')
  .optional()
  .default('')
const revision = z
  .number({ error: 'ჩანაწერის ვერსია არასწორია.' })
  .int('ვერსია უნდა იყოს მთელი რიცხვი.')
  .min(0, 'ვერსია არასწორია.')
const localTime = z
  .string({ error: 'მიუთითეთ თარიღი და დრო.' })
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'თარიღი და დრო არასწორია.')
  .refine((value) => {
    const parsed = new Date(`${value}:00Z`)
    return (
      Number.isFinite(parsed.getTime()) &&
      parsed.toISOString().slice(0, 16) === value
    )
  }, 'თარიღი და დრო არასწორია.')
export const attendanceReviewSchema = z.object({
  sessionId: identifier,
  revision,
  reason: reviewNote,
  decision: z.enum(['approve', 'reject'], { error: 'აირჩიეთ გადაწყვეტილება.' }),
  approveOutside: z.boolean({ error: 'მიუთითეთ დამატებითი დროის დამტკიცება.' }),
})
export const attendanceCorrectionSchema = z
  .object({
    sessionId: identifier,
    revision,
    reason: optionalAttendanceReasonSchema,
    start: localTime,
    end: localTime,
  })
  .refine((value) => value.end > value.start, {
    path: ['end'],
    message: 'დასრულება უნდა იყოს დაწყების შემდეგ.',
  })
export const manualAttendanceSchema = z
  .object({
    userId: recordIdSchema,
    requestId: identifier,
    start: localTime,
    includeEnd: z.boolean({ error: 'მიუთითეთ დასრულების არჩევანი.' }),
    end: z.union([localTime, z.literal('')]),
    reason: optionalAttendanceReasonSchema,
  })
  .refine(
    (value) =>
      !value.includeEnd || (value.end !== '' && value.end > value.start),
    { path: ['end'], message: 'დასრულება უნდა იყოს დაწყების შემდეგ.' },
  )
export const attendanceListSchema = z.object({
  userId: recordIdSchema.optional(),
  page: z
    .number({ error: 'გვერდი არასწორია.' })
    .int('გვერდი არასწორია.')
    .min(0, 'გვერდი არასწორია.')
    .max(10000, 'გვერდი არასწორია.'),
  exceptionsOnly: z.boolean({ error: 'ფილტრი არასწორია.' }).default(false),
})
export const attendanceHistorySchema = z.object({ sessionId: identifier })
export const attendanceCorrectionsSchema = attendanceListSchema.pick({
  page: true,
})
export const employeeSessionListSchema = attendanceCorrectionsSchema.extend({
  date: scheduleDateSchema,
})
export const attendanceSearchSchema = z.object({
  userId: recordIdSchema.optional(),
  correctionsPage: attendanceListSchema.shape.page.default(0),
})
const startGraceMinutes = z
  .number({ error: 'მიუთითეთ წუთების რაოდენობა.' })
  .int('მიუთითეთ მთელი წუთები.')
  .min(0, 'მინიმუმ 0 წუთი.')
  .max(MAX_START_GRACE_MINUTES, `მაქსიმუმ ${MAX_START_GRACE_MINUTES} წუთი.`)
/** Company start grace periods; 0 disables a grace. */
export const attendanceStartGraceSchema = z.object({
  lateStartGraceMinutes: startGraceMinutes,
  earlyStartGraceMinutes: startGraceMinutes,
  revision,
})
export const attendanceLimitSchema = z.object({
  maxOpenHours: z
    .number({ error: 'მიუთითეთ საათების რაოდენობა.' })
    .int('მიუთითეთ მთელი საათები.')
    .min(8, 'მინიმუმ 8 საათი.')
    .max(72, 'მაქსიმუმ 72 საათი.'),
  /** Minutes after the scheduled end before a fixed-salary session closes; 0 closes it at the end. */
  fixedSalaryCheckoutGraceMinutes: z
    .number({ error: 'მიუთითეთ წუთების რაოდენობა.' })
    .int('მიუთითეთ მთელი წუთები.')
    .min(0, 'მინიმუმ 0 წუთი.')
    .max(
      MAX_FIXED_SALARY_CHECKOUT_GRACE_MINUTES,
      `მაქსიმუმ ${MAX_FIXED_SALARY_CHECKOUT_GRACE_MINUTES} წუთი.`,
    ),
  revision,
})
