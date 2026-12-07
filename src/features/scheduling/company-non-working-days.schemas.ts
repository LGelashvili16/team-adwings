import { z } from 'zod'
import {
  MAX_NON_WORKING_DAYS_PER_ADD,
  countRangeDays,
} from './company-non-working-days.rules'
import { scheduleDateSchema } from './scheduling.schemas'

const dayName = z
  .string({ error: 'მიუთითეთ დასახელება.' })
  .trim()
  .min(2, 'დასახელება უნდა შეიცავდეს მინიმუმ 2 სიმბოლოს.')
  .max(100, 'დასახელება არ უნდა აღემატებოდეს 100 სიმბოლოს.')

const boundedDate = scheduleDateSchema.refine(
  (value) => value >= '2000-01-01' && value <= '2100-12-31',
  'თარიღი დასაშვებ საზღვრებში უნდა იყოს.',
)

const tooManyDays = `ერთდროულად მაქსიმუმ ${MAX_NON_WORKING_DAYS_PER_ADD} დღის მონიშვნაა შესაძლებელი.`

/** One company-wide non-working date as sent to the server. */
export const nonWorkingDayInputSchema = z.object({
  date: boundedDate,
  name: dayName,
})

/** Add form: one name for a single day or an inclusive range of days. */
export const nonWorkingDayRangeFormSchema = z.object({
  range: z
    .object({ startDate: boundedDate, endDate: boundedDate })
    .refine(
      (range) => range.endDate >= range.startDate,
      'დასრულების თარიღი დაწყებაზე ადრე ვერ იქნება.',
    )
    .refine(
      (range) =>
        countRangeDays(range.startDate, range.endDate) <=
        MAX_NON_WORKING_DAYS_PER_ADD,
      tooManyDays,
    ),
  name: dayName,
})

export const addNonWorkingDaysSchema = z.strictObject(
  {
    days: z
      .array(nonWorkingDayInputSchema, { error: 'აირჩიეთ თარიღები.' })
      .min(1, 'აირჩიეთ მინიმუმ ერთი თარიღი.')
      .max(MAX_NON_WORKING_DAYS_PER_ADD, tooManyDays)
      .refine(
        (days) => new Set(days.map((day) => day.date)).size === days.length,
        'თარიღები არ უნდა მეორდებოდეს.',
      ),
  },
  { error: 'დასვენების დღეების მონაცემები არასწორია.' },
)

export const removeNonWorkingDaySchema = z.strictObject(
  { id: z.uuid({ error: 'ჩანაწერი ვერ მოიძებნა.' }) },
  { error: 'ჩანაწერი ვერ მოიძებნა.' },
)

export const nonWorkingDaysYearSchema = z.strictObject(
  {
    year: z
      .number({ error: 'წელი არასწორია.' })
      .int('წელი არასწორია.')
      .min(2000, 'წელი არასწორია.')
      .max(2100, 'წელი არასწორია.'),
  },
  { error: 'წელი არასწორია.' },
)

export type NonWorkingDayInput = z.infer<typeof nonWorkingDayInputSchema>
