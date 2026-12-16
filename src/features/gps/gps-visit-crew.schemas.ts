import { z } from 'zod'

const identifier = z.uuid({ error: 'ჩანაწერის იდენტიფიკატორი არასწორია.' })

/** Optional: an empty reason stores a default note, so every change in the history explains itself. */
const reason = z
  .string({ error: 'მიზეზი არასწორია.' })
  .trim()
  .max(500, 'მიზეზი არ უნდა აღემატებოდეს 500 სიმბოლოს.')
  .refine(
    (value) => value.length === 0 || value.length >= 5,
    'მიზეზი უნდა შეიცავდეს მინიმუმ 5 სიმბოლოს ან დატოვეთ ცარიელი.',
  )

/** Reads one GPS job visit's crew for correction. */
export const gpsVisitCrewReadSchema = z.strictObject(
  { visitId: identifier },
  { error: 'GPS ვიზიტის მოთხოვნა არასწორია.' },
)

/**
 * One crew correction: remove a person, add a person, or both at once to replace one with the
 * other. The reason is optional (decided on 2026-12-16); an empty one stores a default note.
 */
export const gpsVisitCrewCorrectionSchema = z
  .strictObject(
    {
      visitId: identifier,
      removeEmployeeId: identifier.nullable(),
      addEmployeeId: identifier.nullable(),
      reason: reason.default(''),
    },
    { error: 'შემსრულებლების შესწორება არასწორია.' },
  )
  .refine(
    (value) => value.removeEmployeeId !== null || value.addEmployeeId !== null,
    {
      path: ['addEmployeeId'],
      message: 'აირჩიეთ ამოსაღები ან დასამატებელი თანამშრომელი.',
    },
  )
  .refine((value) => value.removeEmployeeId !== value.addEmployeeId, {
    path: ['addEmployeeId'],
    message: 'ერთი და იგივე თანამშრომლის ჩანაცვლება შეუძლებელია.',
  })

/** The sheet's form: an empty string means no person on that side. */
export const gpsVisitCrewFormSchema = z
  .object({
    removeEmployeeId: z.string({ error: 'არჩევანი არასწორია.' }),
    addEmployeeId: z.string({ error: 'არჩევანი არასწორია.' }),
    reason,
  })
  .refine((value) => value.removeEmployeeId || value.addEmployeeId, {
    path: ['addEmployeeId'],
    message: 'აირჩიეთ ამოსაღები ან დასამატებელი თანამშრომელი.',
  })

export type GpsVisitCrewFormValues = z.input<typeof gpsVisitCrewFormSchema>
