import { z } from 'zod'

/** Optional: an empty reason stores a default note, so every revision explains itself. */
const reason = z
  .string({ error: 'მიზეზი არასწორია.' })
  .trim()
  .max(500, 'მიზეზი არ უნდა აღემატებოდეს 500 სიმბოლოს.')
  .refine(
    (value) => value.length === 0 || value.length >= 5,
    'მიზეზი უნდა შეიცავდეს მინიმუმ 5 სიმბოლოს ან დატოვეთ ცარიელი.',
  )

/** One-way road distance in kilometres with one decimal, 0.1 to 1000 km. */
const distanceKm = z
  .number({ error: 'მიუთითეთ მანძილი კილომეტრებში.' })
  .min(0.1, 'მანძილი 0.1 კმ-ზე ნაკლები ვერ იქნება.')
  .max(1000, 'მანძილი 1000 კმ-ს ვერ გადააჭარბებს.')
  .refine(
    // Floating point: 12.3 * 10 is 123.00000000000001, so compare with a tolerance.
    (value) => Math.abs(value * 10 - Math.round(value * 10)) < 1e-9,
    'მიუთითეთ არაუმეტეს ერთი ათწილადი ნიშნისა.',
  )

/**
 * HR's road distance between the office and a job for paid GPS travel. `null` returns the job to
 * the computed distance (straight line times the road factor).
 */
export const jobTravelDistanceSchema = z.strictObject(
  {
    jobId: z.uuid({ error: 'სამუშაოს იდენტიფიკატორი არასწორია.' }),
    distanceKm: distanceKm.nullable(),
    reason: reason.default(''),
  },
  { error: 'მანძილის მონაცემები არასწორია.' },
)

/** The sheet's form: an empty field removes HR's distance. */
export const jobTravelDistanceFormSchema = z.object({
  distanceKm: z
    .string({ error: 'მანძილი არასწორია.' })
    .trim()
    .refine(
      (value) => value === '' || distanceKm.safeParse(Number(value)).success,
      'მიუთითეთ მანძილი 0.1-დან 1000 კმ-მდე, არაუმეტეს ერთი ათწილადი ნიშნისა.',
    ),
  reason,
})

export type JobTravelDistanceInput = z.input<typeof jobTravelDistanceSchema>
export type JobTravelDistanceFormValues = z.input<
  typeof jobTravelDistanceFormSchema
>
