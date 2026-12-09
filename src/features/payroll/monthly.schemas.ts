import { z } from 'zod'
import {
  payrollMonthSchema,
  salaryDetailSchema,
  salaryDirectorySchema,
  salaryToMinor,
} from './salary.schemas'

export { payrollMonthSchema } from './salary.schemas'
/** URL and request state of the adjustments tab. */
export const monthlySearchSchema = z.object(
  {
    month: payrollMonthSchema.optional(),
    page: salaryDirectorySchema.shape.page,
    q: salaryDirectorySchema.shape.q,
    sort: salaryDirectorySchema.shape.sort,
  },
  { error: 'ფილტრები არასწორია.' },
)
export const adjustmentsSearchSchema = monthlySearchSchema
export type AdjustmentsSearch = z.infer<typeof adjustmentsSearchSchema>

export const monthlyDetailSchema = z.strictObject(
  {
    month: payrollMonthSchema,
    userId: salaryDetailSchema.shape.userId,
    page: salaryDirectorySchema.shape.page,
  },
  { error: 'თანამშრომლის უწყისის მოთხოვნა არასწორია.' },
)
const money = z
  .number({ error: 'მიუთითეთ სწორი თანხა.' })
  .int('თანხა მიუთითეთ თეთრებში.')
  .min(0, 'თანხა უარყოფითი ვერ იქნება.')
  .max(100000000, 'თანხა არ უნდა აღემატებოდეს 1 000 000 ლარს.')
const adjustmentNote = z
  .string({ error: 'შენიშვნა არასწორია.' })
  .trim()
  .max(500, 'შენიშვნა არ უნდა აღემატებოდეს 500 სიმბოლოს.')
const adjustmentDate = z.iso.date({ error: 'აირჩიეთ ჩანაწერის სწორი თარიღი.' })
const adjustmentFields = {
  kind: z.enum(['bonus', 'premium', 'compensation', 'fine'], {
    error: 'აირჩიეთ ჩანაწერის ტიპი.',
  }),
  amountMinor: money.min(1, 'თანხა უნდა იყოს ნულზე მეტი.'),
  reason: adjustmentNote.default(''),
}
const adjustmentError = {
  error: 'ბონუსის, პრემიის, კომპენსაციის ან ჯარიმის ჩანაწერი არასწორია.',
}
/**
 * Stored line shape. `date` is the company-local day the bonus, premium, compensation or fine
 * belongs to and decides its half of the month. Lines saved before dates existed have none;
 * they are kept as they are, count only in the whole-month view and never accept a new undated
 * line beside them (see `undatedAdjustmentIssue`).
 */
export const storedMonthlyAdjustmentSchema = z.strictObject(
  { ...adjustmentFields, date: adjustmentDate.optional() },
  adjustmentError,
)
/** A written line. New lines always carry a date; the save schemas check it lies in the earning month. */
export const monthlyAdjustmentSchema = storedMonthlyAdjustmentSchema
/** Lines of one save must be dated inside the earning month. */
const adjustmentsInMonth = (
  value: { month: string; adjustments: { date?: string }[] },
  context: z.RefinementCtx,
) => {
  value.adjustments.forEach((line, index) => {
    if (line.date && !line.date.startsWith(`${value.month}-`))
      context.addIssue({
        code: 'custom',
        path: ['adjustments', index, 'date'],
        message: 'ჩანაწერის თარიღი არჩეულ თვეში უნდა იყოს.',
      })
  })
}
const requestId = z
  .uuid({ error: 'განაახლეთ ფორმა.' })
  .transform((v) => v.toLowerCase())
export const monthlyAdjustmentsSaveSchema = z
  .strictObject(
    {
      month: payrollMonthSchema,
      userId: salaryDetailSchema.shape.userId,
      expectedVersion: z
        .number({ error: 'განაახლეთ ჩანაწერი.' })
        .int('ვერსია არასწორია.')
        .min(0, 'ვერსია არასწორია.')
        .max(2147483646, 'ვერსია ამოწურულია.'),
      requestId,
      adjustments: z
        .array(monthlyAdjustmentSchema, { error: 'ჩანაწერები არასწორია.' })
        .max(20, 'დაამატეთ მაქსიმუმ 20 ჩანაწერი.'),
    },
    { error: 'დამატებითი ჩანაწერების მონაცემები არასწორია.' },
  )
  .superRefine(adjustmentsInMonth)
const decimal = z
  .string({ error: 'მიუთითეთ რიცხვი.' })
  .trim()
  .regex(/^\d{1,7}([.,]\d{1,2})?$/, 'რიცხვი მიუთითეთ მაქსიმუმ ორი ათწილადით.')
/** Adjustments sheet form. Amounts stay decimal text until submission converts them to tetri. */
export const monthlyAdjustmentsFormSchema = z.object(
  {
    adjustments: z
      .array(
        z.object(
          {
            kind: adjustmentFields.kind,
            date: z
              .string({ error: 'აირჩიეთ ჩანაწერის თარიღი.' })
              .min(1, 'აირჩიეთ ჩანაწერის თარიღი.')
              .pipe(adjustmentDate),
            amount: decimal.refine(
              (v) => salaryToMinor(v) > 0 && salaryToMinor(v) <= 100000000,
              'მიუთითეთ დადებითი თანხა, მაქსიმუმ 1 000 000 ლარი.',
            ),
            reason: adjustmentNote,
          },
          { error: 'დამატებითი ჩანაწერი არასწორია.' },
        ),
        { error: 'დამატებითი ჩანაწერების სია არასწორია.' },
      )
      .max(20, 'დაამატეთ მაქსიმუმ 20 ჩანაწერი.'),
  },
  { error: 'ჩანაწერების ფორმა არასწორია.' },
)
export type MonthlySearch = z.infer<typeof monthlySearchSchema>
export type MonthlyAdjustment = z.infer<typeof storedMonthlyAdjustmentSchema>
export const monthlyAdjustmentKinds = adjustmentFields.kind.options
