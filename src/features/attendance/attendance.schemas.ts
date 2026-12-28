import { z } from 'zod'
import { recordIdSchema } from '#/lib/route-schemas'
import { scheduleDateSchema } from '#/features/scheduling/scheduling.schemas'
import { MAX_START_GRACE_MINUTES } from './attendance.rules'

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
    /** Empty keeps a running session running; the server refuses it for a finished one. */
    end: z.union([localTime, z.literal('')], {
      error: 'თარიღი და დრო არასწორია.',
    }),
  })
  .refine((value) => value.end === '' || value.end > value.start, {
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
    /** Approve the finished record in the same save, for an entry HR has already verified. */
    approve: z
      .boolean({ error: 'მიუთითეთ დადასტურების არჩევანი.' })
      .default(false),
    /** With approve: also approve the time outside the schedule, as in the review form. */
    approveOutside: z
      .boolean({ error: 'მიუთითეთ ზეგანაკვეთურის არჩევანი.' })
      .default(false),
  })
  .refine(
    (value) =>
      !value.includeEnd || (value.end !== '' && value.end > value.start),
    { path: ['end'], message: 'დასრულება უნდა იყოს დაწყების შემდეგ.' },
  )
  .refine((value) => !value.approve || value.includeEnd, {
    path: ['approve'],
    message: 'დადასტურება შესაძლებელია მხოლოდ გასვლის დროით.',
  })
  .refine((value) => value.approve || !value.approveOutside, {
    path: ['approveOutside'],
    message: 'ზეგანაკვეთური დამტკიცდება მხოლოდ ჩანაწერთან ერთად.',
  })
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
const clockTime = z
  .string({ error: 'მიუთითეთ დრო.' })
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'მიუთითეთ დრო ფორმატით 00:00.')
/**
 * Company-local automatic clock-out times. The morning time must stay after the fixed 05:00
 * after-hours window, so an early-morning session always has a later cutoff. The bounds match
 * the attendance_setting_checkout_times_valid database check.
 */
export const attendanceAutoCheckoutSchema = z.object({
  eveningCheckoutTime: clockTime.refine(
    (value) => value >= '12:00',
    'საღამოს დრო უნდა იყოს 12:00-დან 23:59-მდე.',
  ),
  morningCheckoutTime: clockTime.refine(
    (value) => value >= '06:00' && value <= '14:00',
    'დილის დრო უნდა იყოს 06:00-დან 14:00-მდე.',
  ),
  checkoutAllowanceMinutes: z
    .number({ error: 'მიუთითეთ წუთების რაოდენობა.' })
    .int('მიუთითეთ მთელი წუთები.')
    .min(0, 'დამატებითი დრო უნდა იყოს 0-დან 240 წუთამდე.')
    .max(240, 'დამატებითი დრო უნდა იყოს 0-დან 240 წუთამდე.'),
  // End of the evening rest period; matches attendance_setting_rest_period_valid.
  restPeriodEndTime: clockTime.refine(
    (value) => value >= '12:00',
    'დასვენების პერიოდის დასრულება უნდა იყოს 12:00-დან 23:59-მდე.',
  ),
  revision,
})
/** HR lifts a night clock-out lock before it ends by itself. */
export const attendanceNightLockLiftSchema = z.object({
  lockId: identifier,
  sessionId: identifier,
  // Optional for HR: an empty string stores a default note, so the audit row always explains itself.
  reason: z
    .string({ error: 'მიზეზი არასწორია.' })
    .trim()
    .max(500, 'მიზეზი არ უნდა აღემატებოდეს 500 სიმბოლოს.')
    .refine(
      (value) => value.length === 0 || value.length >= 5,
      'მიზეზი უნდა შეიცავდეს მინიმუმ 5 სიმბოლოს ან დატოვეთ ცარიელი.',
    ),
})
/**
 * HR unblocks clock-in after checking the real end of the session that caused the block. HR may
 * also record when the employee really arrived that morning, so the blocked morning is not lost.
 */
export const attendanceClockUnblockSchema = z
  .object({
    blockId: identifier,
    sessionId: identifier,
    revision,
    end: localTime,
    includeArrival: z.boolean({ error: 'მიუთითეთ მოსვლის დროის არჩევანი.' }),
    arrivedAt: z.union([localTime, z.literal('')]),
    // Optional for HR: an empty string stores a default note, so the audit row always explains itself.
    reason: z
      .string({ error: 'მიზეზი არასწორია.' })
      .trim()
      .max(500, 'მიზეზი არ უნდა აღემატებოდეს 500 სიმბოლოს.')
      .refine(
        (value) => value.length === 0 || value.length >= 5,
        'მიზეზი უნდა შეიცავდეს მინიმუმ 5 სიმბოლოს ან დატოვეთ ცარიელი.',
      ),
  })
  .refine((value) => !value.includeArrival || value.arrivedAt !== '', {
    path: ['arrivedAt'],
    message: 'მიუთითეთ მოსვლის დრო.',
  })
  .refine(
    (value) =>
      !value.includeArrival ||
      value.arrivedAt === '' ||
      value.arrivedAt >= value.end,
    {
      path: ['arrivedAt'],
      message: 'მოსვლა უნდა იყოს დავიწყებული სესიის დასრულების შემდეგ.',
    },
  )
