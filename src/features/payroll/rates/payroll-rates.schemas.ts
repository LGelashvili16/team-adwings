import { z } from 'zod'
import {
  bandLengthsMinutes,
  fixedRestDayBases,
  parseClock,
} from './payroll-rates.rules'
import type { RateRules } from './payroll-rates.rules'

const percent = (label: string) =>
  z
    .number({ error: `მიუთითეთ ${label}.` })
    .int('მიუთითეთ მთელი პროცენტი.')
    .min(100, 'კოეფიციენტი 100%-ზე ნაკლები ვერ იქნება.')
    .max(300, 'კოეფიციენტი 300%-ს ვერ გადააჭარბებს.')

const minutes = (label: string, max: number) =>
  z
    .number({ error: `მიუთითეთ ${label}.` })
    .int('მიუთითეთ მთელი წუთები.')
    .min(0, 'მნიშვნელობა უარყოფითი ვერ იქნება.')
    .max(max, `მნიშვნელობა ${max} წუთს ვერ გადააჭარბებს.`)

/** Local `HH:MM` boundary on a 15-minute grid, so every band edge is a clean wall-clock time. */
const bandClock = z
  .string({ error: 'მიუთითეთ დრო.' })
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'დრო უნდა იყოს ფორმატით 00:00.')
  .refine(
    (value) => parseClock(value) % 15 === 0,
    'დრო უნდა იყოს 15 წუთის ჯერადი.',
  )

export const payrollRateBandsSchema = z
  .strictObject(
    {
      daytimeStart: bandClock,
      eveningStart: bandClock,
      nightStart: bandClock,
    },
    { error: 'მიუთითეთ დღის მონაკვეთები.' },
  )
  .superRefine((bands, context) => {
    const lengths = bandLengthsMinutes(bands)
    if (!lengths) return
    // The three bands run clockwise daytime -> evening -> night and must tile the whole day.
    if (lengths.evening <= 0)
      context.addIssue({
        code: 'custom',
        path: ['eveningStart'],
        message: 'საღამოს დაწყება დღის დაწყებისგან განსხვავებული უნდა იყოს.',
      })
    if (lengths.night <= 0)
      context.addIssue({
        code: 'custom',
        path: ['nightStart'],
        message: 'ღამის დაწყება საღამოს დაწყებისგან განსხვავებული უნდა იყოს.',
      })
    if (
      lengths.daytime <= 0 ||
      lengths.daytime + lengths.evening + lengths.night !== 24 * 60
    )
      context.addIssue({
        code: 'custom',
        path: ['daytimeStart'],
        message:
          'მონაკვეთები თანმიმდევრობით უნდა იყოს: დღე, საღამო, ღამე, და სრულ დღეს უნდა ფარავდეს.',
      })
  })

/** The GPS counter's own bands and premiums; its daytime band is always the base rate, like clock-in time. */
export const payrollGpsRateRulesSchema = z.strictObject(
  {
    bands: payrollRateBandsSchema,
    eveningPercent: percent('GPS საღამოს კოეფიციენტი'),
    nightPercent: percent('GPS ღამის კოეფიციენტი'),
    restDayPercent: percent('GPS დასვენების დღის კოეფიციენტი'),
    allowanceMinutes: minutes('დამატებითი წუთები', 120),
  },
  { error: 'GPS წესები არასწორია.' },
)

const speed = (label: string) =>
  z
    .number({ error: `მიუთითეთ ${label}.` })
    .int('მიუთითეთ მთელი რიცხვი.')
    .min(20, 'სიჩქარე 20 კმ/სთ-ზე ნაკლები ვერ იქნება.')
    .max(150, 'სიჩქარე 150 კმ/სთ-ს ვერ გადააჭარბებს.')

/** Paid GPS travel: planned time from the road route or the city and highway speeds, paid = min(actual, planned). */
export const payrollGpsTravelRulesSchema = z.strictObject(
  {
    enabled: z.boolean({ error: 'მიუთითეთ, ანაზღაურდება თუ არა გზა.' }),
    citySpeedKmh: speed('სიჩქარე თბილისში'),
    highwaySpeedKmh: speed('სიჩქარე თბილისის გარეთ'),
    bufferMinutes: minutes('დამატებითი წუთები მონაკვეთზე', 120),
    roadFactorPercent: percent('გზის კოეფიციენტი'),
    reviewThresholdMinutes: minutes('გადამოწმების ზღვარი', 600).min(
      10,
      'ზღვარი 10 წუთზე ნაკლები ვერ იქნება.',
    ),
  },
  { error: 'GPS გზის წესები არასწორია.' },
)

/** Business trips: the default daily money of a new trip (tetri) and the rest-day percentage of the day pay. */
export const payrollBusinessTripRulesSchema = z.strictObject(
  {
    dailyAllowanceMinor: z
      .number({ error: 'მიუთითეთ დღიური ანაზღაურება.' })
      .int('თანხა მიუთითეთ თეთრის სიზუსტით.')
      .min(0, 'თანხა უარყოფითი ვერ იქნება.')
      .max(100_000, 'დღიური ანაზღაურება 1000 ლარს ვერ გადააჭარბებს.'),
    restDayPercent: percent('დასვენების დღის კოეფიციენტი მივლინებაში'),
  },
  { error: 'მივლინების წესები არასწორია.' },
)

export const payrollRateRulesSchema = z.strictObject(
  {
    bands: payrollRateBandsSchema,
    eveningPercent: percent('საღამოს კოეფიციენტი'),
    nightPercent: percent('ღამის კოეფიციენტი'),
    hourlyRestDayPercent: percent('დასვენების დღის კოეფიციენტი'),
    fixedRestDayBonusPercent: percent('ბონუსის კოეფიციენტი'),
    fixedOvertimePercent: percent('ზეგანაკვეთური სამუშაოს კოეფიციენტი'),
    fixedRestDayBasis: z.enum(fixedRestDayBases, {
      error: 'აირჩიეთ ბონუსის გამოთვლის წესი.',
    }),
    gps: payrollGpsRateRulesSchema,
    gpsTravel: payrollGpsTravelRulesSchema,
    businessTrip: payrollBusinessTripRulesSchema,
    daytimeAllowanceMinutes: minutes('დამატებითი დღის დრო', 720),
    shortRestDayMinutes: minutes('მოკლე ცვლის ზღვარი', 720),
    gpsLongVisitMinutes: minutes('GPS გრძელი ვიზიტის ზღვარი', 2880).min(
      60,
      'ზღვარი 60 წუთზე ნაკლები ვერ იქნება.',
    ),
  },
  { error: 'ანაზღაურების წესები არასწორია.' },
)

/** Earning month as `YYYY-MM`; rules always start on the first day of that company-local month. */
export const rateMonthSchema = z
  .string({ error: 'აირჩიეთ თვე.' })
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'აირჩიეთ სწორი თვე.')
  .refine(
    (value) => value >= '2000-01' && value <= '2100-12',
    'თვე დასაშვებ საზღვრებში უნდა იყოს.',
  )

/** Optional audit note: empty means the service records a default note, otherwise 5-500 characters. */
const reason = z
  .string({ error: 'მიზეზი არასწორია.' })
  .trim()
  .max(500, 'მიზეზი არ უნდა აღემატებოდეს 500 სიმბოლოს.')
  .refine(
    (value) => !value || value.length >= 5,
    'მიზეზი უნდა შეიცავდეს მინიმუმ 5 სიმბოლოს.',
  )

const expectedVersion = z
  .number({ error: 'განაახლეთ გვერდი.' })
  .int('ვერსია არასწორია.')
  .min(0, 'ვერსია არასწორია.')
  .max(2147483646, 'ვერსიის ლიმიტი ამოწურულია.')

export const savePayrollRatesSchema = z.strictObject(
  {
    effectiveMonth: rateMonthSchema,
    rules: payrollRateRulesSchema,
    reason: reason.default(''),
    expectedVersion,
  },
  { error: 'ანაზღაურების წესების მონაცემები არასწორია.' },
)

export const cancelPayrollRatesSchema = z.strictObject(
  {
    version: z
      .number({ error: 'ცვლილება ვერ მოიძებნა.' })
      .int('ცვლილება ვერ მოიძებნა.')
      .min(1, 'ცვლილება ვერ მოიძებნა.')
      .max(2147483647, 'ცვლილება ვერ მოიძებნა.'),
    reason: reason.default(''),
    expectedVersion,
  },
  { error: 'გაუქმების მონაცემები არასწორია.' },
)

export const payrollRatesHistorySchema = z.strictObject(
  {
    page: z
      .number({ error: 'გვერდის ნომერი არასწორია.' })
      .int('გვერდის ნომერი არასწორია.')
      .min(1, 'გვერდის ნომერი არასწორია.')
      .max(1000, 'გვერდის ნომერი არასწორია.')
      .default(1),
  },
  { error: 'ისტორიის მოთხოვნა არასწორია.' },
)

/** URL state of the rates page: the open history page. Invalid values fall back to the first page. */
export const payrollRatesSearchSchema = z.object({
  historyPage: z.coerce.number().int().min(1).max(1000).catch(1).default(1),
})

/** Form state uses the same rules plus the editable start month and reason. */
export const payrollRatesFormSchema = z.object({
  effectiveMonth: rateMonthSchema,
  rules: payrollRateRulesSchema,
  reason,
})

// The calculation uses `RateRules` from the client-safe rules module; this fails to compile if the schema drifts from it.
type MatchesRateRules<T extends RateRules> = T
export type ParsedRateRules = MatchesRateRules<
  z.infer<typeof payrollRateRulesSchema>
>

export type SavePayrollRatesInput = z.infer<typeof savePayrollRatesSchema>
export type CancelPayrollRatesInput = z.infer<typeof cancelPayrollRatesSchema>
export type PayrollRatesFormValues = z.infer<typeof payrollRatesFormSchema>
