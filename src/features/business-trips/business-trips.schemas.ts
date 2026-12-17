import { z } from 'zod'
import {
  salaryAmountInput,
  salaryToMinor,
} from '#/features/payroll/salary.schemas'
import { teamMemberRoles } from '#/features/teams/teams.rules'
import {
  BUSINESS_TRIP_MAX_MEMBERS,
  BUSINESS_TRIP_MAX_STOPS,
  tripShapeIssue,
} from './business-trips.rules'

const tripId = z.uuid({ error: 'მივლინების იდენტიფიკატორი არასწორია.' })
const revision = z
  .number({ error: 'ვერსია არასწორია.' })
  .int('ვერსია არასწორია.')
  .min(0, 'ვერსია არასწორია.')
const date = z.iso.date({ error: 'მიუთითეთ სწორი თარიღი.' })
const reason = (label: string) =>
  z
    .string({ error: `მიუთითეთ ${label}.` })
    .trim()
    .min(5, 'მიზეზი მინიმუმ 5 სიმბოლოა.')
    .max(500, 'მიზეზი მაქსიმუმ 500 სიმბოლოა.')

/** List filters, kept in the URL. `active` hides cancelled trips. */
export const businessTripSearchSchema = z.object({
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
    .enum(['active', 'cancelled', 'all'], { error: 'სტატუსი არასწორია.' })
    .optional(),
})
export type BusinessTripSearch = z.infer<typeof businessTripSearchSchema>

export const businessTripIdSchema = z.object({ tripId })

/** Daily money typed in GEL, for example "30" or "30,50"; at most 1000 GEL. */
const dailyAllowance = z
  .string({ error: 'მიუთითეთ დღიური ანაზღაურება.' })
  .trim()
  .regex(/^\d{1,4}([.,]\d{1,2})?$/, 'მიუთითეთ თანხა, მაგალითად 30 ან 30.50.')
  .refine(
    (value) => salaryToMinor(value) <= 100_000,
    'დღიური ანაზღაურება 1000 ლარს ვერ გადააჭარბებს.',
  )

export const tripStopInputSchema = z.object({
  /** Existing stop being kept; absent for a new stop. */
  id: z.uuid({ error: 'ადგილის იდენტიფიკატორი არასწორია.' }).optional(),
  label: z
    .string({ error: 'მიუთითეთ ადგილის დასახელება.' })
    .trim()
    .min(1, 'მიუთითეთ ადგილის დასახელება.')
    .max(200, 'დასახელება მაქსიმუმ 200 სიმბოლოა.'),
  // Georgia and its neighbourhood; a point far away is almost certainly a mistaken pin.
  latitude: z
    .number({ error: 'აირჩიეთ ადგილი რუკაზე.' })
    .min(40, 'ადგილი საქართველოს ფარგლებს გარეთაა.')
    .max(44, 'ადგილი საქართველოს ფარგლებს გარეთაა.'),
  longitude: z
    .number({ error: 'აირჩიეთ ადგილი რუკაზე.' })
    .min(39, 'ადგილი საქართველოს ფარგლებს გარეთაა.')
    .max(47.5, 'ადგილი საქართველოს ფარგლებს გარეთაა.'),
  arrivalDate: date,
})
export type TripStopInput = z.infer<typeof tripStopInputSchema>

/** Where the drives start and end (decision 20): the company office, or a custom place. */
export const tripOriginInputSchema = z.discriminatedUnion(
  'kind',
  [
    z.object({ kind: z.literal('office') }),
    tripStopInputSchema
      .pick({ label: true, latitude: true, longitude: true })
      .extend({ kind: z.literal('custom') }),
  ],
  { error: 'აირჩიეთ გასვლის ადგილი.' },
)
export type TripOriginInput = z.infer<typeof tripOriginInputSchema>

export const tripMemberInputSchema = z.object({
  employeeId: z.uuid({ error: 'თანამშრომელი არასწორია.' }),
  startDate: date,
  endDate: date,
})
export type TripMemberInput = z.infer<typeof tripMemberInputSchema>

/** The create and edit form. The same rules run again on the server (`tripShapeIssue`). */
export const businessTripFormSchema = z
  .object({
    title: z
      .string({ error: 'მიუთითეთ მივლინების დასახელება.' })
      .trim()
      .min(1, 'მიუთითეთ მივლინების დასახელება.')
      .max(120, 'დასახელება მაქსიმუმ 120 სიმბოლოა.'),
    startDate: date,
    endDate: date,
    dailyAllowance,
    origin: tripOriginInputSchema,
    stops: z
      .array(tripStopInputSchema, { error: 'ადგილები არასწორია.' })
      .min(1, 'დაამატეთ მინიმუმ ერთი ადგილი.')
      .max(
        BUSINESS_TRIP_MAX_STOPS,
        `მაქსიმუმ ${BUSINESS_TRIP_MAX_STOPS} ადგილი.`,
      ),
    members: z
      .array(tripMemberInputSchema, { error: 'თანამშრომლები არასწორია.' })
      .min(1, 'დაამატეთ მინიმუმ ერთი თანამშრომელი.')
      .max(
        BUSINESS_TRIP_MAX_MEMBERS,
        `მაქსიმუმ ${BUSINESS_TRIP_MAX_MEMBERS} თანამშრომელი.`,
      ),
  })
  .superRefine((trip, context) => {
    const issue = tripShapeIssue(trip)
    if (issue) context.addIssue({ code: 'custom', message: issue })
  })
export type BusinessTripFormValues = z.input<typeof businessTripFormSchema>

/** Create (no `tripId`) or edit (with `tripId` and the revision the form was loaded with). */
export const saveBusinessTripSchema = z
  .object({
    tripId: tripId.optional(),
    revision: revision.optional(),
    trip: businessTripFormSchema,
  })
  .refine(
    (value) => (value.tripId === undefined) === (value.revision === undefined),
    { message: 'მივლინების ვერსია არასწორია.' },
  )
export type SaveBusinessTripInput = z.infer<typeof saveBusinessTripSchema>

/** Text HR leaves empty stays empty; anything typed must still be 5 to 500 characters. */
const optionalReason = z
  .string({ error: 'მიზეზი არასწორია.' })
  .trim()
  .max(500, 'მიზეზი მაქსიმუმ 500 სიმბოლოა.')
  .refine(
    (value) => value === '' || value.length >= 5,
    'მიზეზი მინიმუმ 5 სიმბოლოა.',
  )

/** Cancelling needs no reason; an empty one is recorded as `NO_CANCEL_REASON`. */
export const cancelBusinessTripSchema = z.object({
  tripId,
  revision,
  reason: optionalReason,
})

export const recalculateBusinessTripSchema = z.object({ tripId, revision })

/** HR's own distance and drive time for one drive (decision 14). */
export const correctTripDriveSchema = z.object({
  tripId,
  revision,
  driveId: z.uuid({ error: 'მონაკვეთი არასწორია.' }),
  distanceKm: z
    .number({ error: 'მიუთითეთ მანძილი კილომეტრებში.' })
    .min(0, 'მანძილი უარყოფითი ვერ იქნება.')
    .max(2000, 'მანძილი 2000 კმ-ს ვერ გადააჭარბებს.'),
  minutes: z
    .number({ error: 'მიუთითეთ გზაში გატარებული წუთები.' })
    .int('მიუთითეთ მთელი წუთები.')
    .min(1, 'მინიმუმ 1 წუთი.')
    .max(48 * 60, 'მაქსიმუმ 48 საათი.'),
  reason: reason('შესწორების მიზეზი'),
})

/** Roles a trip's people are picked from, the same field roles as a job crew. */
export const tripCandidateRoles = teamMemberRoles
/** Sales managers rarely travel with a crew, so they are opt-in like in the job crew picker. */
export const defaultTripCandidateRoles = teamMemberRoles.filter(
  (role) => role !== 'sales_manager',
)

export const tripCandidateSearchSchema = z.object({
  q: z
    .string({ error: 'ძიება არასწორია.' })
    .trim()
    .max(100, 'მაქსიმუმ 100 სიმბოლო.'),
  roles: z
    .array(z.enum(teamMemberRoles, { error: 'როლი არასწორია.' }), {
      error: 'როლები არასწორია.',
    })
    .min(1, 'აირჩიეთ მინიმუმ ერთი როლი.')
    .max(teamMemberRoles.length, 'როლები არასწორია.'),
})
export type TripCandidateSearch = z.infer<typeof tripCandidateSearchSchema>

const routePoint = z.object({
  latitude: tripStopInputSchema.shape.latitude,
  longitude: tripStopInputSchema.shape.longitude,
})
/** Two points whose road route the stop picker previews. */
export const tripRoutePreviewSchema = z.object({
  from: routePoint,
  to: routePoint,
})
export type TripRoutePreviewInput = z.infer<typeof tripRoutePreviewSchema>

/** Daily money for the form from tetri, for example 3000 -> "30.00". */
export function dailyAllowanceInput(minor: number) {
  return salaryAmountInput(minor)
}

/** Exact tetri of the form's daily money. */
export function dailyAllowanceMinor(value: string) {
  return salaryToMinor(value)
}
