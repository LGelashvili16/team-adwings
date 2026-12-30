import { z } from 'zod'
import {
  PAYROLL_DURATION_PATTERN,
  payrollDurationSeconds,
} from './payroll-duration.rules'
import {
  payrollMonthSchema,
  salaryDetailSchema,
  salaryToMinor,
} from './salary.schemas'

export const attendancePayrollItemKindSchema = z.enum(
  [
    'fixed_rest_day_bonus',
    'fixed_overtime',
    'fixed_evening_premium',
    'salary_start_check',
    'missing_scheduled_day',
    'worked_unpaid_day',
    'hourly_earning',
    'gps_job_earning',
    'gps_travel',
    'fixed_gps_travel',
  ],
  { error: 'ჩანაწერის ტიპი არასწორია.' },
)

export const attendancePayrollActionSchema = z.enum(
  ['approved', 'overridden', 'voided', 'resolved', 'converted'],
  { error: 'გადაწყვეტილების ტიპი არასწორია.' },
)

/** Kind of the manual line a converted fixed-salary extra becomes. */
export const conversionLineKindSchema = z.enum(['bonus', 'premium'], {
  error: 'აირჩიეთ ბონუსი ან პრემია.',
})

export const attendancePayrollPeriodSchema = z.enum(
  ['all', 'first', 'second'],
  { error: 'პერიოდი არასწორია.' },
)

export const attendancePayrollDetailSchema = z.strictObject(
  {
    month: payrollMonthSchema,
    userId: salaryDetailSchema.shape.userId,
  },
  { error: 'თანამშრომლის გამოთვლების მოთხოვნა არასწორია.' },
)

/** Optional audit reason: empty means the service records a default note per action, otherwise 5-500 characters. */
const decisionReason = z
  .string({ error: 'მიზეზი არასწორია.' })
  .trim()
  .max(500, 'მიზეზი არ უნდა აღემატებოდეს 500 სიმბოლოს.')
  .refine(
    (value) => !value || value.length >= 5,
    'მიზეზი უნდა შეიცავდეს მინიმუმ 5 სიმბოლოს.',
  )

const noteText = z
  .string({ error: 'შენიშვნა არასწორია.' })
  .trim()
  .max(500, 'შენიშვნა არ უნდა აღემატებოდეს 500 სიმბოლოს.')
const optionalNote = noteText.default('')

const money = z
  .number({ error: 'მიუთითეთ სწორი თანხა.' })
  .int('თანხა მიუთითეთ თეთრებში.')
  .min(0, 'თანხა უარყოფითი ვერ იქნება.')
  .max(100000000, 'თანხა არ უნდა აღემატებოდეს 1 000 000 ლარს.')

/** Identifies one calculated item and the state the reviewer saw, so stale decisions are rejected. */
const decisionItemFields = {
  itemKey: z
    .string({ error: 'ჩანაწერის იდენტიფიკატორი არასწორია.' })
    .trim()
    .min(3, 'ჩანაწერის იდენტიფიკატორი არასწორია.')
    .max(160, 'ჩანაწერის იდენტიფიკატორი არასწორია.'),
  itemKind: attendancePayrollItemKindSchema,
  expectedVersion: z
    .number({ error: 'განაახლეთ ჩანაწერი.' })
    .int('ვერსია არასწორია.')
    .min(0, 'ვერსია არასწორია.')
    .max(2147483646, 'ვერსია ამოწურულია.'),
  sourceHash: z
    .string({ error: 'განაახლეთ გამოთვლის მონაცემები.' })
    .regex(/^[a-f0-9]{64}$/, 'განაახლეთ გამოთვლის მონაცემები.'),
}

/** Client-generated idempotency key of one decision; a retry with the same key is not saved twice. */
const decisionRequestId = z
  .uuid({ error: 'განაახლეთ ფორმა.' })
  .transform((value) => value.toLowerCase())

export const saveAttendancePayrollDecisionSchema = z
  .strictObject(
    {
      month: payrollMonthSchema,
      userId: salaryDetailSchema.shape.userId,
      ...decisionItemFields,
      action: attendancePayrollActionSchema,
      overrideAmountMinor: money.nullable().optional(),
      overrideSeconds: z
        .number({ error: 'დრო არასწორია.' })
        .int('დრო არასწორია.')
        .min(0, 'დრო უარყოფითი ვერ იქნება.')
        .max(2678400, 'დროის მნიშვნელობა დასაშვებ საზღვარს აღემატება.')
        .nullable()
        .optional(),
      note: optionalNote.optional(),
      /** Converted only: whether the manual line is a bonus or a premium. */
      lineKind: conversionLineKindSchema.optional(),
      reason: decisionReason.default(''),
      requestId: decisionRequestId,
    },
    { error: 'გადაწყვეტილების მონაცემები არასწორია.' },
  )
  .refine(
    (value) =>
      value.action !== 'overridden' || value.overrideAmountMinor != null,
    {
      path: ['overrideAmountMinor'],
      message: 'კორექტირებისას მიუთითეთ ახალი თანხა.',
    },
  )
  .refine(
    (value) =>
      value.action !== 'converted' ||
      ((value.overrideAmountMinor ?? 0) > 0 && value.lineKind !== undefined),
    {
      path: ['overrideAmountMinor'],
      message: 'ბონუსად დამატებისას მიუთითეთ ნულზე მეტი თანხა.',
    },
  )

const decimalText = z
  .string({ error: 'მიუთითეთ სწორი რიცხვი.' })
  .trim()
  .regex(/^\d{1,7}([.,]\d{1,2})?$/, 'რიცხვი მიუთითეთ მაქსიმუმ ორი ათწილადით.')

export const attendancePayrollDecisionFormSchema = z
  .object({
    action: attendancePayrollActionSchema,
    overrideAmount: z.union([
      decimalText.refine(
        (value) => salaryToMinor(value) <= 100000000,
        'თანხა არ უნდა აღემატებოდეს 1 000 000 ლარს.',
      ),
      z.literal(''),
    ]),
    // Hours and minutes (`სს:წწ`), at most a 31-day month.
    overrideHours: z.union([
      z
        .string({ error: 'საათები მიუთითეთ ფორმატით სს:წწ.' })
        .trim()
        .regex(PAYROLL_DURATION_PATTERN, 'საათები მიუთითეთ ფორმატით სს:წწ.')
        .refine(
          (value) => (payrollDurationSeconds(value) ?? 0) <= 744 * 3600,
          'საათები უნდა იყოს 00:00-დან 744:00-მდე.',
        ),
      z.literal(''),
    ]),
    note: noteText,
    lineKind: conversionLineKindSchema,
    reason: decisionReason,
  })
  .refine(
    (value) => value.action !== 'overridden' || value.overrideAmount !== '',
    {
      path: ['overrideAmount'],
      message: 'კორექტირებისას მიუთითეთ ახალი თანხა ლარში.',
    },
  )
  .refine(
    (value) =>
      value.action !== 'converted' || salaryToMinor(value.overrideAmount) > 0,
    {
      path: ['overrideAmount'],
      message: 'მიუთითეთ ნულზე მეტი თანხა ლარში.',
    },
  )

export type SaveAttendancePayrollDecisionInput = z.infer<
  typeof saveAttendancePayrollDecisionSchema
>

export const bulkDecisionChoiceSchema = z.enum(['confirm', 'decline'], {
  error: 'აირჩიეთ გადაწყვეტილება.',
})

/** A bulk decision records one reason on many items, so unlike a single decision it is required. */
const bulkDecisionReason = z
  .string({ error: 'მიზეზი არასწორია.' })
  .trim()
  .min(5, 'მიუთითეთ მიზეზი, მინიმუმ 5 სიმბოლო.')
  .max(500, 'მიზეზი არ უნდა აღემატებოდეს 500 სიმბოლოს.')

/** A month holds at most a few dozen items per employee; the cap keeps one request bounded. */
export const MAX_BULK_DECISION_ITEMS = 100

export const saveAttendancePayrollBulkDecisionSchema = z
  .strictObject(
    {
      month: payrollMonthSchema,
      userId: salaryDetailSchema.shape.userId,
      choice: bulkDecisionChoiceSchema,
      reason: bulkDecisionReason,
      items: z
        .array(
          z.strictObject(
            { ...decisionItemFields, requestId: decisionRequestId },
            { error: 'ჩანაწერის მონაცემები არასწორია.' },
          ),
          { error: 'ჩანაწერების სია არასწორია.' },
        )
        .min(1, 'აირჩიეთ მინიმუმ ერთი ჩანაწერი.')
        .max(
          MAX_BULK_DECISION_ITEMS,
          `ერთდროულად მაქსიმუმ ${MAX_BULK_DECISION_ITEMS} ჩანაწერის გადაწყვეტაა შესაძლებელი.`,
        ),
    },
    { error: 'გადაწყვეტილების მონაცემები არასწორია.' },
  )
  .refine(
    (value) =>
      new Set(value.items.map((item) => item.itemKey)).size ===
        value.items.length &&
      new Set(value.items.map((item) => item.requestId)).size ===
        value.items.length,
    { path: ['items'], message: 'ჩანაწერები მეორდება. განაახლეთ გვერდი.' },
  )

/** The bulk decision dialog: which outcome and the shared reason. */
export const bulkDecisionFormSchema = z.object({
  choice: bulkDecisionChoiceSchema,
  reason: bulkDecisionReason,
})
