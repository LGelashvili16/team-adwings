import { formatSalary } from '#/features/payroll/salary.presentation'
import { formatGeorgianDate, formatGeorgianShortDate } from '#/lib/date-format'
import type {
  BusinessTripEventAction,
  BusinessTripRouteSource,
  BusinessTripStatus,
} from '#/db/schema/business-trips/business-trip.schema'

export const businessTripStatusLabels: Record<BusinessTripStatus, string> = {
  active: 'აქტიური',
  cancelled: 'გაუქმებული',
}

/** Badge text for a person's trip day on the attendance pages (decision 16). */
export const businessTripDayLabel = 'მივლინება'

export const businessTripStatusVariants: Record<
  BusinessTripStatus,
  'green' | 'secondary'
> = {
  active: 'green',
  cancelled: 'secondary',
}

/** Who gave a drive's numbers; OSRM and Geoapify use OpenStreetMap data and are credited by name. */
export const routeSourceLabels: Record<BusinessTripRouteSource, string> = {
  osrm: 'OSRM',
  geoapify: 'Geoapify',
  computed: 'სწორი ხაზით გამოთვლილი',
  manual: 'ხელით შესწორებული',
}

export const tripEventLabels: Record<BusinessTripEventAction, string> = {
  created: 'შეიქმნა',
  updated: 'შეიცვალა',
  route_recalculated: 'მარშრუტი გადაითვალა',
  drive_corrected: 'მონაკვეთი შესწორდა',
  cancelled: 'გაუქმდა',
}

/** Tetri as Georgian lari, for example 3000 -> "30,00 ₾". */
export function formatTripMoney(minor: number) {
  return formatSalary({ amountMinor: minor })
}

/** Up to two initials for a person's avatar, for example "ნინო ბერიძე" -> "ნბ". */
export function tripPersonInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
}

/** Road distance, for example 348000 -> "348 კმ" and 12100 -> "12,1 კმ". */
export function formatTripDistance(meters: number) {
  const km = meters / 1000
  return `${km >= 100 ? Math.round(km) : km.toFixed(1).replace('.', ',')} კმ`
}

/** Drive time, for example 16920 -> "4 სთ 42 წთ". */
export function formatTripDuration(seconds: number) {
  const minutes = Math.round(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} წთ`
  return rest === 0 ? `${hours} სთ` : `${hours} სთ ${rest} წთ`
}

/** Inclusive date range, for example "8 იანვარი, 2027 - 10 იანვარი, 2027". */
export function formatTripDates(startDate: string, endDate: string) {
  return startDate === endDate
    ? formatGeorgianDate(startDate)
    : `${formatGeorgianShortDate(startDate)} - ${formatGeorgianShortDate(endDate)}`
}

/** A drive's ends: a stop name, or the office. */
export function drivePointLabel(label: string | null) {
  return label ?? 'ოფისი'
}
