import { z } from 'zod'
import { salaryToMinor } from '#/features/payroll/salary.schemas'

const userId = z
  .string({ error: 'თანამშრომელი არასწორია.' })
  .min(1, 'თანამშრომელი არასწორია.')
  .max(128, 'თანამშრომელი არასწორია.')
const page = z.coerce
  .number({ error: 'გვერდი არასწორია.' })
  .int('გვერდი არასწორია.')
  .min(1, 'გვერდი არასწორია.')
  .max(10000, 'გვერდი არასწორია.')
  .default(1)
export const employmentDateSchema = z.iso
  .date({ error: 'აირჩიეთ სწორი თარიღი.' })
  .pipe(
    z
      .string()
      .refine((value) => value >= '1900-01-01', 'თარიღი უნდა იყოს 1900 წლიდან.')
      .refine(
        (value) => value <= '2100-12-31',
        'თარიღი არ უნდა აღემატებოდეს 2100 წელს.',
      ),
  )
const changeReason = z
  .string({ error: 'მიუთითეთ ცვლილების მიზეზი.' })
  .trim()
  .min(5, 'მიზეზი უნდა შეიცავდეს მინიმუმ 5 სიმბოლოს.')
  .max(500, 'მიზეზი არ უნდა აღემატებოდეს 500 სიმბოლოს.')
const reason = changeReason.optional()
const revision = z
  .number({ error: 'განაახლეთ მონაცემები.' })
  .int('ვერსია არასწორია.')
  .min(0, 'ვერსია არასწორია.')
  .max(2147483646, 'ვერსიის ლიმიტი ამოწურულია.')

export const employmentSearchSchema = z.object({
  employmentPage: page,
  employmentHistoryPage: page,
})
export const employmentDirectoryStatusSchema = z.enum(['current', 'former'], {
  error: 'აირჩიეთ დასაქმების სტატუსი.',
})
export const employmentReadSchema = z.object(
  { userId, ...employmentSearchSchema.shape },
  { error: 'მოთხოვნა არასწორია.' },
)
export const employmentPeriodFactsSchema = z.object({
  startDate: employmentDateSchema,
  endDate: employmentDateSchema.nullable(),
  voided: z.boolean(),
})
export const employmentWriteSchema = z
  .strictObject(
    {
      userId,
      expectedRevision: revision,
      periodId: z.uuid({ error: 'პერიოდი არასწორია.' }).nullable(),
      startDate: employmentDateSchema,
      endDate: employmentDateSchema.nullable(),
      reason,
    },
    { error: 'პერიოდის მონაცემები არასწორია.' },
  )
  .refine(
    (value) => value.endDate === null || value.endDate >= value.startDate,
    { path: ['endDate'], message: 'დასრულების თარიღი დაწყებამდე ვერ იქნება.' },
  )
export const employmentVoidSchema = z.strictObject(
  {
    userId,
    periodId: z.uuid({ error: 'პერიოდი არასწორია.' }),
    expectedRevision: revision,
    reason,
  },
  { error: 'მოთხოვნა არასწორია.' },
)
/** Stored termination grounds. Only a company-initiated ending can carry a payroll compensation line. */
export const employmentEndTypes = [
  'resignation',
  'company',
  'contract_end',
  'other',
] as const
export const employmentEndTypeSchema = z.enum(employmentEndTypes, {
  error: 'აირჩიეთ დასრულების საფუძველი.',
})
export type EmploymentEndType = z.infer<typeof employmentEndTypeSchema>
export const employmentEndTypeLabels: Record<EmploymentEndType, string> = {
  resignation: 'საკუთარი სურვილით',
  company: 'კომპანიის ინიციატივით',
  contract_end: 'ხელშეკრულების ვადის ამოწურვა',
  other: 'სხვა საფუძველი',
}
/** Optional free-text note. Empty means none; anything typed must still be meaningful. */
const optionalNote = z
  .string({ error: 'შენიშვნა არასწორია.' })
  .trim()
  // The audit row prefixes the termination grounds, so the note keeps room within its 500-character limit.
  .max(450, 'შენიშვნა არ უნდა აღემატებოდეს 450 სიმბოლოს.')
  .refine(
    (value) => !value || value.length >= 5,
    'შენიშვნა უნდა შეიცავდეს მინიმუმ 5 სიმბოლოს.',
  )
/** How the termination compensation is set: none, a multiple of the monthly salary, or a typed amount. */
export const compensationModes = [
  'none',
  'one_month',
  'two_months',
  'manual',
] as const
export const compensationModeSchema = z.enum(compensationModes, {
  error: 'აირჩიეთ კომპენსაცია.',
})
export type CompensationMode = z.infer<typeof compensationModeSchema>
export const compensationMonths = { one_month: 1, two_months: 2 } as const
const amountPattern = /^\d{1,7}([.,]\d{1,2})?$/
const compensationAmount = z
  .string({ error: 'მიუთითეთ კომპენსაციის თანხა.' })
  .trim()
  .refine(
    (value) =>
      !value ||
      (amountPattern.test(value) &&
        salaryToMinor(value) > 0 &&
        salaryToMinor(value) <= 100000000),
    'მიუთითეთ დადებითი თანხა მაქსიმუმ ორი ათწილადით, მაქსიმუმ 1 000 000 ლარი.',
  )
const departureDates = {
  startDate: z.union([employmentDateSchema, z.literal('')]),
  endDate: employmentDateSchema,
  endType: employmentEndTypeSchema,
  reason: optionalNote,
}
const departureDatesOrdered = (value: { startDate: string; endDate: string }) =>
  !value.startDate || value.endDate >= value.startDate
const departureDatesError = {
  path: ['endDate'],
  message: 'ბოლო სამუშაო დღე დაწყების თარიღამდე ვერ იქნება.',
}
const compensationOnlyForCompany =
  'კომპენსაცია მხოლოდ კომპანიის ინიციატივით დასრულებისას ემატება.'
export const endEmploymentFormSchema = z
  .object({
    ...departureDates,
    compensationMode: compensationModeSchema,
    compensation: compensationAmount,
  })
  .refine(departureDatesOrdered, departureDatesError)
  .refine(
    (value) => value.compensationMode === 'none' || value.endType === 'company',
    { path: ['compensationMode'], message: compensationOnlyForCompany },
  )
  .refine(
    (value) => value.compensationMode !== 'manual' || value.compensation !== '',
    { path: ['compensation'], message: 'მიუთითეთ კომპენსაციის თანხა.' },
  )

/** Server contract. Month multiples are priced on the server from the salary agreement, never from a client amount. */
export const departureCompensationSchema = z.discriminatedUnion(
  'kind',
  [
    z.strictObject({
      kind: z.literal('months'),
      months: z.union([z.literal(1), z.literal(2)], {
        error: 'კომპენსაციის თვეების რაოდენობა არასწორია.',
      }),
    }),
    z.strictObject({
      kind: z.literal('manual'),
      /** Exact tetri typed by a payroll manager. */
      amountMinor: z
        .number({ error: 'კომპენსაციის თანხა არასწორია.' })
        .int('კომპენსაციის თანხა არასწორია.')
        .min(1, 'კომპენსაციის თანხა უნდა იყოს ნულზე მეტი.')
        .max(100000000, 'თანხა არ უნდა აღემატებოდეს 1 000 000 ლარს.'),
    }),
  ],
  { error: 'კომპენსაციის მონაცემები არასწორია.' },
)
export type DepartureCompensation = z.infer<typeof departureCompensationSchema>
export const endEmploymentSchema = z
  .strictObject(
    {
      ...departureDates,
      userId,
      expectedRevision: revision,
      /** Null when no compensation is paid. */
      compensation: departureCompensationSchema.nullable(),
    },
    { error: 'დასაქმების დასრულების მონაცემები არასწორია.' },
  )
  .refine(departureDatesOrdered, departureDatesError)
  .refine(
    (value) => value.compensation === null || value.endType === 'company',
    {
      path: ['compensation'],
      message: compensationOnlyForCompany,
    },
  )
export const employmentFormSchema = z
  .object({
    startDate: employmentDateSchema,
    /** Whether this period has already ended. New current periods are closed with the separate departure workflow. */
    ended: z.boolean({ error: 'აირჩიეთ პერიოდის სტატუსი.' }),
    endDate: z.union([employmentDateSchema, z.literal('')], {
      error: 'აირჩიეთ სწორი თარიღი.',
    }),
  })
  .refine((value) => !value.ended || value.endDate !== '', {
    path: ['endDate'],
    message: 'მიუთითეთ დასრულების თარიღი.',
  })
  .refine(
    (value) =>
      !value.ended || !value.endDate || value.endDate >= value.startDate,
    {
      path: ['endDate'],
      message: 'დასრულების თარიღი დაწყებამდე ვერ იქნება.',
    },
  )
export const employmentRangeSchema = z
  .object({
    employeeId: z.uuid({ error: 'თანამშრომელი არასწორია.' }),
    startDate: employmentDateSchema,
    endDate: employmentDateSchema,
  })
  .refine(
    (value) =>
      value.endDate >= value.startDate &&
      Date.parse(value.endDate) - Date.parse(value.startDate) <= 365 * 86400000,
    { path: ['endDate'], message: 'აირჩიეთ სწორი პერიოდი, მაქსიმუმ 366 დღე.' },
  )
export const employmentBatchRangeSchema = z
  .object({
    employeeIds: z.array(z.uuid({ error: 'თანამშრომელი არასწორია.' })),
    startDate: employmentDateSchema,
    endDate: employmentDateSchema,
  })
  .refine(
    (value) =>
      value.endDate >= value.startDate &&
      Date.parse(value.endDate) - Date.parse(value.startDate) <= 365 * 86400000,
    { path: ['endDate'], message: 'აირჩიეთ სწორი პერიოდი, მაქსიმუმ 366 დღე.' },
  )
