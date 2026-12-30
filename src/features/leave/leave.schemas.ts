import { z } from 'zod'
import { isSingleDayLeave } from './leave.rules'

export const leaveKindSchema = z.enum(
  [
    'day_off',
    'unpaid_day_off',
    'vacation',
    'sick_leave',
    'unpaid_leave',
    'early_leave',
  ],
  { error: 'აირჩიეთ მოთხოვნის ტიპი.' },
)
/** Company-local HH:MM leaving time of an early leave. */
export const leaveTimeSchema = z
  .string({ error: 'მიუთითეთ წასვლის დრო.' })
  .regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, 'მიუთითეთ წასვლის დრო (სს:წწ).')
export const leaveStatusSchema = z.enum(
  ['pending', 'approved', 'rejected', 'cancelled'],
  {
    error: 'აირჩიეთ მოთხოვნის სტატუსი.',
  },
)
const date = z.iso
  .date({ error: 'მიუთითეთ სწორი თარიღი.' })
  .pipe(
    z
      .string()
      .refine(
        (value) => value >= '2000-01-01' && value <= '2100-12-31',
        'თარიღი უნდა იყოს 2000 წლიდან 2100 წლამდე.',
      ),
  )
const endDate = date
  .or(z.literal(''))
  .nullable()
  .transform((value) => value || null)
const dates = { startDate: date, endDate }
export const singleDayError = 'ამ მოთხოვნისთვის აირჩიეთ მხოლოდ ერთი თარიღი.'
export function hasValidDayOffDates(value: {
  kind: string
  startDate: string
  endDate: string | null
}) {
  return !isSingleDayLeave(value.kind) || value.startDate === value.endDate
}
const validRange = (value: {
  startDate: string
  endDate: string | null
  kind?: string
}) =>
  !date.safeParse(value.startDate).success ||
  value.endDate === null ||
  !date.safeParse(value.endDate).success ||
  (value.endDate >= value.startDate &&
    (value.kind === 'sick_leave' ||
      Date.parse(value.endDate) - Date.parse(value.startDate) <=
        365 * 86400000))
const rangeError = {
  message:
    'დასრულება უნდა იყოს დაწყების შემდეგ ან იმავე დღეს; პერიოდი არ უნდა აღემატებოდეს 366 დღეს.',
  path: ['endDate'],
}
const optionalLeaveTime = leaveTimeSchema.or(z.literal('')).nullable()
const noteSchema = z
  .string({ error: 'მიუთითეთ ტექსტი.' })
  .trim()
  .max(500, 'მაქსიმუმ 500 სიმბოლო.')
type LeaveDraft = {
  kind: string
  startDate: string
  endDate: string | null
  leaveTime?: string | null
}
/** Cross-field request rules shared by the form and the server schema. */
function checkLeaveRequest(value: LeaveDraft, ctx: z.RefinementCtx) {
  if (!validRange(value)) ctx.addIssue({ code: 'custom', ...rangeError })
  if (!hasValidDayOffDates(value))
    ctx.addIssue({ code: 'custom', message: singleDayError, path: ['endDate'] })
  if (value.kind !== 'sick_leave' && value.endDate === null)
    ctx.addIssue({
      code: 'custom',
      message: 'მიუთითეთ დასრულების თარიღი.',
      path: ['endDate'],
    })
  if (value.kind === 'early_leave' && !value.leaveTime)
    ctx.addIssue({
      code: 'custom',
      message: 'მიუთითეთ წასვლის დრო.',
      path: ['leaveTime'],
    })
}
/** Only an early leave keeps a time; every other kind stores null. */
function normalizeLeaveTime<T extends LeaveDraft>(value: T) {
  return {
    ...value,
    leaveTime:
      value.kind === 'early_leave' && value.leaveTime ? value.leaveTime : null,
  }
}
/** Server input: a missing time defaults to null, so older clients keep working. */
export const createLeaveSchema = z
  .object(
    {
      kind: leaveKindSchema,
      ...dates,
      leaveTime: optionalLeaveTime.default(null),
      note: noteSchema,
    },
    { error: 'მოთხოვნის მონაცემები არასწორია.' },
  )
  .superRefine(checkLeaveRequest)
  .transform(normalizeLeaveTime)
/** Form input: the field is always present. */
export const createLeaveFormSchema = z
  .object(
    {
      kind: leaveKindSchema,
      ...dates,
      leaveTime: optionalLeaveTime,
      note: noteSchema,
    },
    { error: 'მოთხოვნის მონაცემები არასწორია.' },
  )
  .superRefine(checkLeaveRequest)
  .transform(normalizeLeaveTime)
const reviewDescriptionSchema = z
  .string({ error: 'აღწერა უნდა იყოს ტექსტი.' })
  .trim()
  .max(500, 'მაქსიმუმ 500 სიმბოლო.')
export const reviewLeaveSchema = z
  .object(
    {
      id: z.uuidv7({ error: 'მოთხოვნის იდენტიფიკატორი არასწორია.' }),
      revision: z
        .number({ error: 'განაახლეთ მოთხოვნა.' })
        .int('ვერსია არასწორია.')
        .min(0, 'ვერსია არასწორია.'),
      action: z.enum(['modified', 'approved', 'rejected'], {
        error: 'აირჩიეთ მოქმედება.',
      }),
      ...dates,
      // Early leave only: the reviewer may change the leaving time; ignored for other kinds.
      leaveTime: leaveTimeSchema.nullable().default(null),
      reason: reviewDescriptionSchema.default(''),
    },
    { error: 'განხილვის მონაცემები არასწორია.' },
  )
  .refine(
    (value) => value.endDate === null || value.endDate >= value.startDate,
    rangeError,
  )
export const reviewLeaveFormSchema = reviewLeaveSchema.safeExtend({
  leaveTime: leaveTimeSchema.nullable(),
  reason: reviewDescriptionSchema,
})
/** New dates for an already approved request; its kind and approval stay as they are. */
export const correctLeaveSchema = z
  .object(
    {
      id: reviewLeaveSchema.shape.id,
      revision: reviewLeaveSchema.shape.revision,
      ...dates,
      reason: reviewDescriptionSchema,
    },
    { error: 'შესწორების მონაცემები არასწორია.' },
  )
  .refine(
    (value) => value.endDate === null || value.endDate >= value.startDate,
    rangeError,
  )
export type CorrectLeaveInput = z.input<typeof correctLeaveSchema>
export const cancelLeaveSchema = z.object(
  {
    id: reviewLeaveSchema.shape.id,
    revision: reviewLeaveSchema.shape.revision,
  },
  { error: 'გაუქმების მონაცემები არასწორია.' },
)
/** Cancels an approved one-day request; the description is optional and reaches the employee. */
export const cancelApprovedLeaveSchema = cancelLeaveSchema.extend({
  reason: reviewDescriptionSchema,
})
export type CancelApprovedLeaveInput = z.input<typeof cancelApprovedLeaveSchema>
export const leaveSearchSchema = z.object(
  {
    requestId: z
      .uuid({ error: 'მოთხოვნის იდენტიფიკატორი არასწორია.' })
      .optional(),
    page: z
      .number({ error: 'გვერდი არასწორია.' })
      .int('გვერდი არასწორია.')
      .min(1, 'გვერდი არასწორია.')
      .max(100000, 'გვერდი არასწორია.')
      .optional(),
    q: z
      .string({ error: 'ძიება არასწორია.' })
      .trim()
      .max(100, 'მაქსიმუმ 100 სიმბოლო.')
      .optional(),
    status: z
      .enum(['all', ...leaveStatusSchema.options], {
        error: 'სტატუსი არასწორია.',
      })
      .optional(),
    sort: z
      .enum(['newest', 'oldest', 'date-asc', 'date-desc'], {
        error: 'დალაგება არასწორია.',
      })
      .optional(),
  },
  { error: 'ძიების მონაცემები არასწორია.' },
)
export type LeaveSearch = z.infer<typeof leaveSearchSchema>
export const leaveFilterSchema = leaveSearchSchema
  .omit({ page: true, requestId: true })
  .required()
export type CreateLeaveInput = z.input<typeof createLeaveFormSchema>
export type ReviewLeaveInput = z.input<typeof reviewLeaveFormSchema>

export const closeSickLeaveSchema = z.object(
  {
    id: reviewLeaveSchema.shape.id,
    revision: reviewLeaveSchema.shape.revision,
    endDate: date,
  },
  { error: 'ბიულეტენის დახურვის მონაცემები არასწორია.' },
)
export function hasValidLeaveRange(value: {
  kind: string
  startDate: string
  endDate: string | null
}) {
  return validRange(value)
}

/** Revisions the requester's own list displayed; at most one page of requests per receipt. */
export const acknowledgeLeaveSchema = z.object(
  {
    items: z
      .array(cancelLeaveSchema, { error: 'მოთხოვნების სია არასწორია.' })
      .min(1, 'მოთხოვნების სია არასწორია.')
      .max(20, 'მოთხოვნების სია არასწორია.'),
  },
  { error: 'ნახვის მონაცემები არასწორია.' },
)

/** Live leave indicator state; carries flags only, never request content. */
export const leaveRealtimeSchema = z.object({
  changed: z.boolean(),
  hasPendingLeaveRequests: z.boolean(),
  hasUnreadOwnLeave: z.boolean(),
})
