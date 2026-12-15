import { z } from 'zod'
import { georgiaLocationError, isLocationInGeorgia } from './jobs.geography'
import { jobsMonthRange } from './jobs.dates'
import { teamRoleFilterSchema } from '#/features/teams/teams.schemas'
import { teamMemberRoles } from '#/features/teams/teams.rules'

const jobDateSchema = z.iso
  .date({ error: 'თარიღი არასწორია.' })
  .refine(
    (date) => date >= '1900-01-01' && date <= '2100-12-31',
    'აირჩიეთ თარიღი 1900 და 2100 წლებს შორის.',
  )
export const jobDeadlineSchema = jobDateSchema.nullable()
const requiredJobDeadlineSchema = z
  .string({ error: 'მიუთითეთ სამუშაოს ვადა.' })
  .min(1, 'მიუთითეთ სამუშაოს ვადა.')
  .pipe(jobDateSchema)

export const jobStatusSchema = z.enum(
  ['pending', 'en_route', 'on_site', 'completed', 'rejected'],
  { error: 'სამუშაოს სტატუსი არასწორია.' },
)
export const jobKindSchema = z.enum(['installation', 'measurement', 'other'], {
  error: 'სამუშაოს ტიპი არასწორია.',
})
export const defaultJobGeofenceDiameter = 200
const geofenceDiameterError = 'შეიყვანეთ მთელი რიცხვი 1-დან 32767 მეტრამდე.'
const jobGeofenceDiameterSchema = z
  .number({ error: geofenceDiameterError })
  .int(geofenceDiameterError)
  .min(1, geofenceDiameterError)
  .max(32767, geofenceDiameterError)
export const jobGeofenceSettingsSchema = z.object({
  diameter: jobGeofenceDiameterSchema,
})
export const jobGeofenceFormSchema = z.object({
  diameter: z
    .string()
    .trim()
    .regex(/^\d+$/, geofenceDiameterError)
    .transform(Number)
    .pipe(jobGeofenceDiameterSchema),
})
export const jobIdSchema = z.uuid({
  error: 'სამუშაოს იდენტიფიკატორი არასწორია.',
})
const versionSchema = z
  .number({ error: 'ვერსია არასწორია.' })
  .int('ვერსია არასწორია.')
  .min(1, 'ვერსია არასწორია.')
export const jobLocationSchema = z
  .object({
    longitude: z
      .number({ error: 'გრძედი არასწორია.' })
      .min(-180, 'გრძედი არასწორია.')
      .max(180, 'გრძედი არასწორია.'),
    latitude: z
      .number({ error: 'განედი არასწორია.' })
      .min(-85, 'განედი არასწორია.')
      .max(85, 'განედი არასწორია.'),
  })
  .refine(isLocationInGeorgia, {
    path: ['latitude'],
    message: georgiaLocationError,
  })

/** Zone diameter offered for a newly placed office, in meters. */
export const defaultOfficeDiameter = 200
/** The company office: a point in Georgia and its zone diameter, saved by administrators and owners. */
export const companyOfficeSchema = z
  .object({
    longitude: jobLocationSchema.shape.longitude,
    latitude: jobLocationSchema.shape.latitude,
    diameter: jobGeofenceDiameterSchema,
  })
  .refine(isLocationInGeorgia, {
    path: ['latitude'],
    message: georgiaLocationError,
  })
/** Office dialog: the point comes from the map, the diameter is typed. */
export const companyOfficeFormSchema = z
  .object({
    longitude: jobLocationSchema.shape.longitude,
    latitude: jobLocationSchema.shape.latitude,
    diameter: jobGeofenceFormSchema.shape.diameter,
  })
  .refine(isLocationInGeorgia, {
    path: ['latitude'],
    message: georgiaLocationError,
  })

const jobEmployeeIdsSchema = z
  .array(
    z
      .string({ error: 'თანამშრომელი არასწორია.' })
      .min(1, 'აირჩიეთ თანამშრომელი.')
      .max(256, 'იდენტიფიკატორი ძალიან გრძელია.'),
    { error: 'თანამშრომლების სია არასწორია.' },
  )
  .max(200, 'შეგიძლიათ დაამატოთ მაქსიმუმ 200 თანამშრომელი.')
  .refine(
    (ids) => new Set(ids).size === ids.length,
    'თანამშრომელი სიაში მეორდება.',
  )
const jobGpsDeviceIdSchema = z
  .uuid({ error: 'GPS მოწყობილობა არასწორია.' })
  .nullable()
/**
 * Optional crew chosen while creating a job. Omitted values mean no crew, so
 * managers without assignment rights keep the same create contract.
 */
const jobCreationCrewSchema = z.object({
  employeeIds: jobEmployeeIdsSchema.default([]),
  gpsDeviceId: jobGpsDeviceIdSchema.default(null),
})

export const jobFieldsSchema = z
  .object({
    longitude: jobLocationSchema.shape.longitude.nullable().default(null),
    latitude: jobLocationSchema.shape.latitude.nullable().default(null),
    title: z
      .string({ error: 'მიუთითეთ სათაური.' })
      .trim()
      .min(3, 'სათაური უნდა შეიცავდეს მინიმუმ 3 სიმბოლოს.')
      .max(160, 'სათაური ძალიან გრძელია.'),
    notes: z
      .string({ error: 'შენიშვნა არასწორია.' })
      .trim()
      .max(4000, 'შენიშვნა ძალიან გრძელია.'),
    address: z
      .string({ error: 'მიუთითეთ მისამართი.' })
      .trim()
      .min(1, 'მიუთითეთ მისამართი.')
      .max(300, 'მისამართი ძალიან გრძელია.'),
    kind: jobKindSchema,
    deadline: jobDeadlineSchema.default(null),
  })
  .superRefine((value, context) => {
    if ((value.longitude === null) !== (value.latitude === null)) {
      context.addIssue({
        code: 'custom',
        path: [value.longitude === null ? 'longitude' : 'latitude'],
        message: 'მიუთითეთ განედი და გრძედი ერთად.',
      })
    } else if (
      value.longitude !== null &&
      value.latitude !== null &&
      !isLocationInGeorgia({
        longitude: value.longitude,
        latitude: value.latitude,
      })
    ) {
      context.addIssue({
        code: 'custom',
        path: ['latitude'],
        message: georgiaLocationError,
      })
    }
  })
export const jobEditorSchema = jobFieldsSchema
  .safeExtend({
    longitude: jobLocationSchema.shape.longitude.nullable(),
    latitude: jobLocationSchema.shape.latitude.nullable(),
    hasCoordinates: z.boolean({ error: 'მდებარეობის არჩევანი არასწორია.' }),
    deadline: requiredJobDeadlineSchema,
    // Only the create flow submits crew fields; edits use the assignment dialog.
    employeeIds: jobEmployeeIdsSchema,
    gpsDeviceId: jobGpsDeviceIdSchema,
  })
  .superRefine((value, context) => {
    if (!value.hasCoordinates) return
    for (const name of ['latitude', 'longitude'] as const) {
      if (value[name] === null)
        context.addIssue({
          code: 'custom',
          path: [name],
          message:
            name === 'latitude' ? 'მიუთითეთ განედი.' : 'მიუთითეთ გრძედი.',
        })
    }
  })
export const createJobSchema = jobFieldsSchema.safeExtend({
  deadline: requiredJobDeadlineSchema,
  requestId: z.uuid({ error: 'მოთხოვნა არასწორია.' }),
  ...jobCreationCrewSchema.shape,
})
export const editJobSchema = jobFieldsSchema.safeExtend({
  id: jobIdSchema,
  version: versionSchema,
  // An omitted field must never silently clear a deadline saved by a newer client.
  deadline: requiredJobDeadlineSchema,
})
export const jobLookupSchema = z.object({ id: jobIdSchema })
export const jobAssignmentFieldsSchema = z.object({
  employeeIds: jobEmployeeIdsSchema,
  teamId: z.uuid({ error: 'გუნდი არასწორია.' }).nullable(),
  teamVersion: versionSchema.nullable(),
  gpsDeviceId: jobGpsDeviceIdSchema,
})
export const jobAssignmentsSchema = jobAssignmentFieldsSchema.extend({
  id: jobIdSchema,
  version: versionSchema,
})
/**
 * Crew candidates start with every field role visible. Sales managers rarely
 * work on site, so they are opt-in through the role filter.
 */
export const defaultJobAssignmentRoles = teamMemberRoles.filter(
  (role) => role !== 'sales_manager',
)
export const jobAssignmentSearchSchema = z.object({
  roles: teamRoleFilterSchema.default(defaultJobAssignmentRoles),
  kind: z.enum(['employees', 'teams', 'devices'], {
    error: 'არჩევანის ტიპი არასწორია.',
  }),
  q: z
    .string({ error: 'ძიება არასწორია.' })
    .trim()
    .max(100, 'ძიება ძალიან გრძელია.'),
  page: z
    .number({ error: 'გვერდი არასწორია.' })
    .int('გვერდი არასწორია.')
    .min(1, 'გვერდი არასწორია.')
    .max(100000, 'გვერდი არასწორია.'),
})
export const jobAssignmentTeamSchema = z.object({
  id: z.uuid({ error: 'გუნდი არასწორია.' }),
})
export const jobAssignmentFilterSchema = jobAssignmentSearchSchema
  .pick({ q: true, roles: true })
  .extend({ roles: jobAssignmentSearchSchema.shape.roles.removeDefault() })
export const jobAssignmentPageSize = 20
export type JobAssignmentSearch = z.infer<typeof jobAssignmentSearchSchema>
export const jobTransitionSchema = z
  .object({
    id: jobIdSchema,
    version: versionSchema,
    status: jobStatusSchema,
    note: z
      .string({ error: 'შენიშვნა არასწორია.' })
      .trim()
      .max(2000, 'შენიშვნა ძალიან გრძელია.'),
  })
  .superRefine((value, context) => {
    if (
      (value.status === 'rejected' || value.status === 'pending') &&
      value.note.length < 5
    )
      context.addIssue({
        code: 'custom',
        path: ['note'],
        message: 'მიუთითეთ მიზეზი, მინიმუმ 5 სიმბოლო.',
      })
  })

export const jobDateRangeSchema = z
  .object({ from: jobDateSchema, to: jobDateSchema })
  .refine((range) => range.from <= range.to, {
    path: ['to'],
    message: 'დასასრული დასაწყისზე ადრე არ უნდა იყოს.',
  })
/**
 * Statuses that still need field work. The jobs map and list show only these by
 * default, so completed and rejected jobs leave the view once they are closed.
 */
export const activeJobStatuses: Array<z.infer<typeof jobStatusSchema>> = [
  'pending',
  'en_route',
  'on_site',
]
/**
 * Multi-choice filters must keep at least one value. Values are deduplicated and
 * kept in the enum's own order so equal selections give the same URL and cache key.
 */
const jobStatusListSchema = z
  .array(jobStatusSchema, { error: 'სტატუსი არასწორია.' })
  .min(1, 'აირჩიეთ მინიმუმ ერთი სტატუსი.')
  .max(jobStatusSchema.options.length, 'სტატუსი არასწორია.')
  .transform((values) =>
    jobStatusSchema.options.filter((option) => values.includes(option)),
  )
const jobKindListSchema = z
  .array(jobKindSchema, { error: 'ტიპი არასწორია.' })
  .min(1, 'აირჩიეთ მინიმუმ ერთი ტიპი.')
  .max(jobKindSchema.options.length, 'ტიპი არასწორია.')
  .transform((values) =>
    jobKindSchema.options.filter((option) => values.includes(option)),
  )
/** Older links carry `all` or a single value; read them as the matching list. */
const jobStatusSearchSchema = z.union(
  [
    jobStatusListSchema,
    z.literal('all').transform(() => [...jobStatusSchema.options]),
    jobStatusSchema.transform((value) => [value]),
  ],
  { error: 'სტატუსი არასწორია.' },
)
const jobKindSearchSchema = z.union(
  [
    jobKindListSchema,
    z.literal('all').transform(() => [...jobKindSchema.options]),
    jobKindSchema.transform((value) => [value]),
  ],
  { error: 'ტიპი არასწორია.' },
)
export const jobFilterSchema = z
  .object({
    from: jobDateSchema,
    to: jobDateSchema,
    q: z
      .string({ error: 'საძიებო ტექსტი არასწორია.' })
      .trim()
      .max(100, 'საძიებო ტექსტი ძალიან გრძელია.'),
    status: jobStatusListSchema,
    kind: jobKindListSchema,
    scope: z.enum(['all', 'mine', 'related'], { error: 'ფილტრი არასწორია.' }),
    deadlineState: z.enum(['all', 'upcoming', 'overdue'], {
      error: 'ვადის ფილტრი არასწორია.',
    }),
    sort: z.enum(
      ['newest', 'oldest', 'title', 'deadline_asc', 'deadline_desc'],
      {
        error: 'დალაგება არასწორია.',
      },
    ),
  })
  .refine((range) => range.from <= range.to, {
    path: ['to'],
    message: 'დასასრული დასაწყისზე ადრე არ უნდა იყოს.',
  })
export const jobSearchSchema = z
  .object({
    from: jobDateSchema.optional(),
    to: jobDateSchema.optional(),
    q: jobFilterSchema.shape.q.default(''),
    status: jobStatusSearchSchema.default(() => [...activeJobStatuses]),
    kind: jobKindSearchSchema.default(() => [...jobKindSchema.options]),
    scope: jobFilterSchema.shape.scope.default('all'),
    deadlineState: jobFilterSchema.shape.deadlineState.default('all'),
    sort: jobFilterSchema.shape.sort.optional(),
    page: z.coerce
      .number({ error: 'გვერდი არასწორია.' })
      .int('გვერდი არასწორია.')
      .min(1, 'გვერდი არასწორია.')
      .max(10000, 'გვერდი არასწორია.')
      .default(1),
    view: z.enum(['map', 'list'], { error: 'ხედი არასწორია.' }).default('map'),
    pin: jobIdSchema.optional(),
  })
  .superRefine((range, context) => {
    if ((range.from === undefined) !== (range.to === undefined))
      context.addIssue({
        code: 'custom',
        path: [range.from === undefined ? 'from' : 'to'],
        message: 'მიუთითეთ პერიოდის დასაწყისი და დასასრული.',
      })
    if (range.from && range.to && range.from > range.to)
      context.addIssue({
        code: 'custom',
        path: ['to'],
        message: 'დასასრული დასაწყისზე ადრე არ უნდა იყოს.',
      })
  })
  .transform((value) => ({
    ...value,
    sort:
      value.sort ?? (value.deadlineState === 'all' ? 'newest' : 'deadline_asc'),
    ...(value.from !== undefined && value.to !== undefined
      ? { from: value.from, to: value.to }
      : jobsMonthRange()),
  }))
export const jobMapSearchSchema = z.object({ q: jobFilterSchema.shape.q })
export const jobsPageSize = 12
export const jobsMapLimit = 300

export const jobsRealtimeSchema = z
  .object({ recipientId: z.string().min(1).max(256), changed: z.boolean() })
  .strict()
