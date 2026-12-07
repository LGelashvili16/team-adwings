import { z } from 'zod'

export const dayOffDaysSchema = z
  .number({ error: 'მიუთითეთ დღეების რაოდენობა.' })
  .int('მიუთითეთ მთელი დღეები.')
  .min(0, 'დღეების რაოდენობა უარყოფითი ვერ იქნება.')
  .max(366, 'მაქსიმუმ 366 დღე.')
export const paidVacationDaysSchema = dayOffDaysSchema.min(
  24,
  'ანაზღაურებადი შვებულება უნდა იყოს მინიმუმ 24 კალენდარული დღე.',
)
const vacationRemainingSchema = z
  .number({ error: 'მიუთითეთ დარჩენილი კალენდარული დღეები.' })
  .int('მიუთითეთ მთელი დღეები.')
  .min(0, 'ბალანსი უარყოფითი ვერ იქნება.')
  .max(100000, 'ბალანსი ძალიან დიდია.')
const revision = z
  .number({ error: 'განაახლეთ მონაცემები.' })
  .int('ვერსია არასწორია.')
  .min(0, 'ვერსია არასწორია.')
export const allowanceTargetSchema = z.object(
  {
    userId: z
      .string({ error: 'თანამშრომელი არასწორია.' })
      .min(1, 'აირჩიეთ თანამშრომელი.')
      .max(128, 'თანამშრომელი არასწორია.'),
  },
  { error: 'თანამშრომელი არასწორია.' },
)
const optionalExplanation = z
  .string({ error: 'მიზეზი არასწორია.' })
  .trim()
  .max(500, 'მაქსიმუმ 500 სიმბოლო.')
export const saveDayOffSettingSchema = z.object(
  {
    defaultDays: dayOffDaysSchema,
    defaultVacationDays: paidVacationDaysSchema.optional(),
    resetYearly: z.boolean({ error: 'აირჩიეთ წლიური განახლების წესი.' }),
    revision,
  },
  { error: 'Day off წესი არასწორია.' },
)
export const adjustDayOffBalanceSchema = allowanceTargetSchema.extend({
  annualDays: dayOffDaysSchema,
  vacationAnnualDays: paidVacationDaysSchema.optional(),
  vacationRemainingDays: vacationRemainingSchema.optional(),
  remainingDays: z
    .number({ error: 'მიუთითეთ დარჩენილი დღეები.' })
    .int('მიუთითეთ მთელი დღეები.')
    .min(0, 'ბალანსი უარყოფითი ვერ იქნება.')
    .max(3660, 'მაქსიმუმ 3660 დღე.'),
  revision,
  year: z
    .number({ error: 'წელი არასწორია.' })
    .int('წელი არასწორია.')
    .min(2000, 'წელი არასწორია.')
    .max(2100, 'წელი არასწორია.'),
  reason: optionalExplanation.optional().default(''),
})
/** The vacation entitlement includes the day offs, so the included part cannot exceed it. */
export const dayOffWithinVacationMessage =
  'Day off-ის ლიმიტი შვებულების ლიმიტს ვერ აღემატება.'
export const saveAllowanceSettingFormSchema = saveDayOffSettingSchema
  .safeExtend({
    defaultVacationDays: paidVacationDaysSchema,
  })
  .refine((value) => value.defaultDays <= value.defaultVacationDays, {
    message: dayOffWithinVacationMessage,
    path: ['defaultDays'],
  })
export const adjustAllowanceBalanceFormSchema = adjustDayOffBalanceSchema
  .safeExtend({
    vacationAnnualDays: paidVacationDaysSchema,
    vacationRemainingDays: vacationRemainingSchema,
    reason: optionalExplanation,
  })
  .refine((value) => value.annualDays <= value.vacationAnnualDays, {
    message: dayOffWithinVacationMessage,
    path: ['annualDays'],
  })
export type DayOffSettingInput = z.infer<typeof saveDayOffSettingSchema>
export type DayOffAdjustmentInput = z.infer<typeof adjustDayOffBalanceSchema>
/** Server projection of the combined balance. */
export type DayOffBalanceView = {
  /** Annual paid-vacation entitlement, day offs included (24 = 21 + 3 by default). */
  vacationAnnualDays: number
  /** Remaining combined pool shared by vacations and day offs. */
  vacationRemainingDays: number
  /** Day offs counted inside the annual vacation entitlement. */
  includedDayOffDays: number
  annualDays: number
  remainingDays: number
  revision: number
  year: number
  resetYearly: boolean
}
