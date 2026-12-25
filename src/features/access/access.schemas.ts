import { z } from 'zod'
import {
  employeeRoleSchema,
  provisionableRoleSchema,
} from '#/lib/authorization/permissions'
import {
  employeeWorkingWeekSchema,
  remoteWeekdaysSchema,
  workLocationOverrideSchema,
} from '#/features/scheduling/scheduling.schemas'
import { dayOffDaysSchema } from '#/features/leave/day-off-allowance.schemas'
import {
  employmentDateSchema,
  employmentDirectoryStatusSchema,
} from '#/features/employees/employment.schemas'
import { accountDirectorySearchSchema } from '#/lib/account-directory.schemas'
import {
  maxPasswordLength,
  minPasswordLength,
  normalizeSetupCode,
  replaceUsernameWhitespace,
  setupCodeAlphabet,
  setupCodeLength,
} from './access.rules'

export { employeeRoleSchema, provisionableRoleSchema }

export const employeeCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'მომხმარებლის სახელი უნდა შეიცავდეს მინიმუმ 3 სიმბოლოს.')
  .max(32, 'მომხმარებლის სახელი ძალიან გრძელია.')
  .regex(
    /^[a-z0-9][a-z0-9._-]*$/,
    'გამოიყენეთ ლათინური ასოები, ციფრები, წერტილი, დეფისი ან ქვედა ტირე.',
  )
/** A reason the administrator may leave empty; the audit entry then describes the action itself. */
export const boundedReasonSchema = z
  .string({ error: 'მიზეზი არასწორია.' })
  .trim()
  .max(500, 'მიზეზი ძალიან გრძელია.')
export const reasonSchema = boundedReasonSchema.min(
  5,
  'მიუთითეთ მოქმედების მიზეზი, მინიმუმ 5 სიმბოლო.',
)
export const accountIdSchema = z
  .string()
  .min(1, 'ანგარიში არასწორია.')
  .max(128, 'ანგარიში არასწორია.')
export const accountLookupSchema = z.object({ userId: accountIdSchema })
export const fullNameSchema = z
  .string()
  .trim()
  .min(2, 'მიუთითეთ სახელი და გვარი.')
  .max(100, 'სახელი ძალიან გრძელია.')
export const contactEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(
    z.union([
      z.literal(''),
      z.email('ელფოსტა არასწორია.').max(254, 'ელფოსტა ძალიან გრძელია.'),
    ]),
  )
export const jobTitleSchema = z
  .string()
  .trim()
  .max(100, 'თანამდებობა ძალიან გრძელია.')
  .default('')
export const phoneSchema = z
  .string()
  .trim()
  .max(32, 'ტელეფონის ნომერი ძალიან გრძელია.')
  .refine(
    (value) => value === '' || /^\+?[0-9][0-9 ()-]{5,30}[0-9]$/.test(value),
    'მიუთითეთ სწორი ტელეფონის ნომერი.',
  )
  .default('')
export const editableEmployeeCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.union([z.literal(''), employeeCodeSchema]))
export const provisionableRolesSchema = z
  .array(provisionableRoleSchema, { error: 'მიუთითეთ როლების სია.' })
  .min(1, 'აირჩიეთ მინიმუმ ერთი როლი.')
  .max(provisionableRoleSchema.options.length, 'როლების რაოდენობა არასწორია.')

/** Profile fields shared by manager-created accounts and the first owner's bootstrap. */
export const accountProfileSchema = z.object({
  name: fullNameSchema,
  contactEmail: contactEmailSchema,
  jobTitle: jobTitleSchema,
  phone: phoneSchema,
  workingWeek: employeeWorkingWeekSchema.nullable().default(null),
  remoteWeekdays: remoteWeekdaysSchema.optional(),
  dayOffAllowance: dayOffDaysSchema.nullable().default(null),
  roles: provisionableRolesSchema.default(['employee']),
})
const employmentDateRequiredMessage = 'მიუთითეთ დასაქმების თარიღი.'
/**
 * A manager-created account always gets its employment date, because payroll
 * cannot calculate a salary for an employee without one.
 */
export const provisionAccountSchema = accountProfileSchema.extend({
  employmentStartDate: z
    .string({ error: employmentDateRequiredMessage })
    .min(1, employmentDateRequiredMessage)
    .pipe(employmentDateSchema),
})
export const bootstrapOwnerSchema = z.object({
  code: employeeCodeSchema,
  name: fullNameSchema,
  contactEmail: contactEmailSchema,
})
/** Employee profile updates and authorized changes to roles and work schedule. */
export const employeeDetailsSchema = z
  .object({
    userId: accountIdSchema,
    code: editableEmployeeCodeSchema.optional(),
    roles: provisionableRolesSchema.optional(),
    expectedRoles: z
      .string({ error: 'ანგარიშის როლები არასწორია.' })
      .min(1, 'ანგარიშის როლები არასწორია.')
      .max(512, 'ანგარიშის როლები არასწორია.')
      .optional(),
    name: fullNameSchema,
    contactEmail: contactEmailSchema,
    jobTitle: jobTitleSchema,
    phone: phoneSchema,
    /** Omitted leaves the schedule untouched, null returns to the company schedule, an array assigns a custom week. */
    workingWeek: employeeWorkingWeekSchema.nullable().optional(),
    remoteWeekdays: remoteWeekdaysSchema.optional(),
    workLocationOverride: workLocationOverrideSchema.optional(),
  })
  .strict()
  .refine(
    (input) => input.roles === undefined || input.expectedRoles !== undefined,
    {
      path: ['roles'],
      message: 'განაახლეთ თანამშრომლის მონაცემები და სცადეთ ხელახლა.',
    },
  )
/** Phone update from personal account settings. */
export const ownPhoneSchema = z.object({ phone: phoneSchema })
export const accountActionSchema = z
  .object({
    userId: accountIdSchema,
    action: z.enum(['issue_activation', 'issue_reset', 'suspend', 'restore'], {
      error: 'მოქმედება არასწორია.',
    }),
    reason: boundedReasonSchema,
  })
  .refine(
    (value) =>
      value.action === 'issue_activation' ||
      value.action === 'issue_reset' ||
      value.reason.length >= 5,
    {
      path: ['reason'],
      message: 'მიუთითეთ მოქმედების მიზეზი, მინიმუმ 5 სიმბოლო.',
    },
  )
export const ownerRecoverySchema = z.object({
  code: employeeCodeSchema,
  reason: reasonSchema,
})
export const employeeAccountSortSchema = z.enum(
  ['name-asc', 'name-desc', 'newest'],
  { error: 'დალაგება არასწორია.' },
)
export type EmployeeAccountSort = z.infer<typeof employeeAccountSortSchema>
export const accountListSchema = z.object({
  page: z
    .number()
    .int('გვერდი არასწორია.')
    .min(1, 'გვერდი არასწორია.')
    .max(10000, 'გვერდი არასწორია.'),
  q: accountDirectorySearchSchema.shape.q,
  employment: employmentDirectoryStatusSchema.optional(),
  sort: employeeAccountSortSchema.optional(),
})
export const accountSearchSchema = accountListSchema.extend({
  page: z.preprocess(
    (value) => (typeof value === 'string' ? Number(value) : value),
    accountListSchema.shape.page.default(1),
  ),
})
export type EmployeeAccountSearch = z.infer<typeof accountSearchSchema>
export const accountPasswordSchema = z
  .string()
  .min(
    minPasswordLength,
    `პაროლი უნდა შეიცავდეს მინიმუმ ${minPasswordLength} სიმბოლოს.`,
  )
  .max(maxPasswordLength, 'პაროლი ძალიან გრძელია.')
export const accountCodeSchema = z
  .string()
  .transform(normalizeSetupCode)
  .pipe(
    z
      .string()
      .regex(
        new RegExp(`^[${setupCodeAlphabet}]{${setupCodeLength}}$`),
        'მიუთითეთ ადმინისტრატორისგან მიღებული ერთჯერადი კოდი.',
      ),
  )
export const completeAccountSchema = z.object({
  code: accountCodeSchema,
  newPassword: accountPasswordSchema,
})
export const activateAccountSchema = completeAccountSchema.extend({
  username: z
    .string({ error: 'მიუთითეთ მომხმარებლის სახელი.' })
    .trim()
    .transform(replaceUsernameWhitespace)
    .pipe(employeeCodeSchema),
})
export const accountSetupFormSchema = completeAccountSchema
  .extend({ confirmPassword: z.string().min(1, 'გაიმეორეთ პაროლი.') })
  .refine((value) => value.newPassword === value.confirmPassword, {
    path: ['confirmPassword'],
    message: 'პაროლები ერთმანეთს არ ემთხვევა.',
  })
export const activateAccountFormSchema = activateAccountSchema
  .extend({ confirmPassword: z.string().min(1, 'გაიმეორეთ პაროლი.') })
  .refine((value) => value.newPassword === value.confirmPassword, {
    path: ['confirmPassword'],
    message: 'პაროლები ერთმანეთს არ ემთხვევა.',
  })
